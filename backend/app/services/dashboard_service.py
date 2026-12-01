from collections.abc import Mapping
from datetime import date, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from fastapi import status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, ErrorCode
from app.core.time import utc_now
from app.models.enums import OrderStatus
from app.models.workshop import Workshop
from app.repositories.dashboard_repository import DashboardRepository, TimeWindow
from app.schemas.dashboard import (
    AppointmentMetrics,
    DashboardPeriod,
    EstimateMetrics,
    MechanicWorkload,
    OrderMetrics,
    PeriodMetrics,
    RevenueMetrics,
    RevenuePoint,
    SeriesGranularity,
    StatusCount,
    TopService,
    WorkshopDashboard,
    WorkshopSnapshot,
)
from app.services.availability import local_day_bounds

DEFAULT_PERIOD_DAYS = 30
MAX_PERIOD_DAYS = 366
DAILY_SERIES_MAX_DAYS = 31
TOP_SERVICES_LIMIT = 5
HOURS_DIGITS = 1
RATE_DIGITS = 4
ZERO = Decimal(0)
OPEN_ORDER_STATUSES: tuple[OrderStatus, ...] = (
    OrderStatus.RECEIVED,
    OrderStatus.DIAGNOSIS,
    OrderStatus.WAITING_FOR_APPROVAL,
    OrderStatus.WAITING_FOR_PARTS,
    OrderStatus.IN_PROGRESS,
    OrderStatus.READY,
)


def period_error(field: str, code: str, message: str) -> AppError:
    return AppError(
        ErrorCode.VALIDATION_ERROR,
        message,
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        details={"fields": [{"field": field, "code": code}]},
    )


def period_length(period: DashboardPeriod) -> int:
    return (period.to_date - period.from_date).days + 1


def resolve_period(from_date: date | None, to_date: date | None, today: date) -> DashboardPeriod:
    end = to_date or today
    start = from_date or end - timedelta(days=DEFAULT_PERIOD_DAYS - 1)
    if end < start:
        raise period_error("to_date", "before_from_date", "The period must end after it starts")
    period = DashboardPeriod(from_date=start, to_date=end)
    if period_length(period) > MAX_PERIOD_DAYS:
        raise period_error(
            "from_date",
            "period_too_long",
            f"The period can be at most {MAX_PERIOD_DAYS} days long",
        )
    return period


def previous_period(period: DashboardPeriod) -> DashboardPeriod:
    end = period.from_date - timedelta(days=1)
    return DashboardPeriod(from_date=end - timedelta(days=period_length(period) - 1), to_date=end)


def series_granularity(period: DashboardPeriod) -> SeriesGranularity:
    if period_length(period) <= DAILY_SERIES_MAX_DAYS:
        return SeriesGranularity.DAY
    return SeriesGranularity.WEEK


def bucket_start(day: date, period: DashboardPeriod, granularity: SeriesGranularity) -> date:
    if granularity is SeriesGranularity.DAY:
        return day
    return max(day - timedelta(days=day.weekday()), period.from_date)


def revenue_series(
    period: DashboardPeriod,
    granularity: SeriesGranularity,
    invoiced: Mapping[date, Decimal],
    paid: Mapping[date, Decimal],
) -> list[RevenuePoint]:
    buckets: dict[date, tuple[Decimal, Decimal]] = {}
    for offset in range(period_length(period)):
        day = period.from_date + timedelta(days=offset)
        key = bucket_start(day, period, granularity)
        invoiced_total, paid_total = buckets.get(key, (ZERO, ZERO))
        buckets[key] = (
            invoiced_total + invoiced.get(day, ZERO),
            paid_total + paid.get(day, ZERO),
        )
    return [
        RevenuePoint(period_start=key, invoiced_gross=invoiced_total, paid_gross=paid_total)
        for key, (invoiced_total, paid_total) in buckets.items()
    ]


def share(part: int, whole: int) -> float | None:
    if whole == 0:
        return None
    return round(part / whole, RATE_DIGITS)


def rounded_hours(value: float | None) -> float | None:
    return None if value is None else round(value, HOURS_DIGITS)


def time_window(period: DashboardPeriod, timezone: ZoneInfo) -> TimeWindow:
    start, _ = local_day_bounds(period.from_date, timezone)
    _, end = local_day_bounds(period.to_date, timezone)
    return TimeWindow(start=start, end=end)


class DashboardService:
    def __init__(self, session: AsyncSession) -> None:
        self._dashboard = DashboardRepository(session)

    async def get(
        self,
        workshop: Workshop,
        from_date: date | None,
        to_date: date | None,
    ) -> WorkshopDashboard:
        timezone = ZoneInfo(workshop.timezone)
        today = utc_now().astimezone(timezone).date()
        period = resolve_period(from_date, to_date, today)
        previous = previous_period(period)
        window = time_window(period, timezone)
        granularity = series_granularity(period)
        invoiced_by_day = await self._dashboard.invoiced_by_day(
            workshop.id, period.from_date, period.to_date
        )
        paid_by_day = await self._dashboard.paid_by_day(workshop.id, window, workshop.timezone)
        return WorkshopDashboard(
            period=period,
            previous_period=previous,
            current=await self._period_metrics(workshop, period, timezone),
            previous=await self._period_metrics(workshop, previous, timezone),
            granularity=granularity,
            revenue_series=revenue_series(period, granularity, invoiced_by_day, paid_by_day),
            top_services=[
                TopService(
                    service_type_id=row.service_type_id,
                    name=row.name,
                    completed_orders=row.completed_orders,
                    invoiced_gross=row.invoiced_gross,
                )
                for row in await self._dashboard.top_services(
                    workshop.id, window, TOP_SERVICES_LIMIT
                )
            ],
            mechanics=[
                MechanicWorkload(
                    mechanic_id=row.mechanic_id,
                    full_name=row.full_name,
                    open_orders=row.open_orders,
                    completed_orders=row.completed_orders,
                )
                for row in await self._dashboard.mechanic_workload(workshop.id, window)
            ],
            snapshot=await self._snapshot(workshop, today, timezone),
        )

    async def _period_metrics(
        self,
        workshop: Workshop,
        period: DashboardPeriod,
        timezone: ZoneInfo,
    ) -> PeriodMetrics:
        window = time_window(period, timezone)
        invoiced_gross, invoice_count = await self._dashboard.invoiced(
            workshop.id, period.from_date, period.to_date
        )
        orders = await self._dashboard.order_counts(workshop.id, window)
        durations = await self._dashboard.repair_durations(workshop.id, window)
        accepted, rejected = await self._dashboard.estimate_decisions(workshop.id, window)
        finished, no_show = await self._dashboard.appointment_outcomes(workshop.id, window)
        return PeriodMetrics(
            revenue=RevenueMetrics(
                invoiced_gross=invoiced_gross,
                invoice_count=invoice_count,
                paid_gross=await self._dashboard.paid(workshop.id, window),
            ),
            orders=OrderMetrics(
                opened=orders.opened,
                completed=orders.completed,
                cancelled=orders.cancelled,
                average_repair_hours=rounded_hours(durations.average_hours),
                median_repair_hours=rounded_hours(durations.median_hours),
            ),
            estimates=EstimateMetrics(
                accepted=accepted,
                rejected=rejected,
                acceptance_rate=share(accepted, accepted + rejected),
            ),
            appointments=AppointmentMetrics(
                finished=finished,
                no_show=no_show,
                no_show_rate=share(no_show, finished),
            ),
        )

    async def _snapshot(
        self,
        workshop: Workshop,
        today: date,
        timezone: ZoneInfo,
    ) -> WorkshopSnapshot:
        open_counts = await self._dashboard.open_orders_by_status(workshop.id)
        outstanding_gross, outstanding_count = await self._dashboard.outstanding(workshop.id)
        tomorrow = today + timedelta(days=1)
        return WorkshopSnapshot(
            open_orders_by_status=[
                StatusCount(status=order_status, count=open_counts.get(order_status, 0))
                for order_status in OPEN_ORDER_STATUSES
            ],
            unassigned_open_orders=await self._dashboard.unassigned_open_orders(workshop.id),
            outstanding_gross=outstanding_gross,
            outstanding_count=outstanding_count,
            appointments_today=await self._dashboard.active_appointments(
                workshop.id, time_window(DashboardPeriod(from_date=today, to_date=today), timezone)
            ),
            appointments_tomorrow=await self._dashboard.active_appointments(
                workshop.id,
                time_window(DashboardPeriod(from_date=tomorrow, to_date=tomorrow), timezone),
            ),
            low_stock_parts=await self._dashboard.low_stock_parts(workshop.id),
        )
