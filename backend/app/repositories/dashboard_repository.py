import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Date, Float, and_, cast, extract, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.appointment import Appointment
from app.models.enums import (
    ACTIVE_APPOINTMENT_STATUSES,
    CLOSED_ORDER_STATUSES,
    AppointmentStatus,
    EstimateStatus,
    InvoiceStatus,
    OrderStatus,
    UserRole,
)
from app.models.estimate import Estimate
from app.models.inventory import Part
from app.models.invoice import Invoice
from app.models.service_order import ServiceOrder
from app.models.service_type import ServiceType
from app.models.user import User
from app.models.workshop import WorkshopMember

SECONDS_PER_HOUR = 3600
MEDIAN_FRACTION = 0.5
ZERO = Decimal(0)


@dataclass(frozen=True)
class TimeWindow:
    start: datetime
    end: datetime


@dataclass(frozen=True)
class OrderCounts:
    opened: int
    completed: int
    cancelled: int


@dataclass(frozen=True)
class RepairDurations:
    average_hours: float | None
    median_hours: float | None


@dataclass(frozen=True)
class MechanicRow:
    mechanic_id: uuid.UUID
    full_name: str
    open_orders: int
    completed_orders: int


@dataclass(frozen=True)
class ServiceRow:
    service_type_id: uuid.UUID
    name: str
    completed_orders: int
    invoiced_gross: Decimal


class DashboardRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def invoiced(
        self,
        workshop_id: uuid.UUID,
        from_date: date,
        to_date: date,
    ) -> tuple[Decimal, int]:
        row = (
            await self._session.execute(
                select(func.coalesce(func.sum(Invoice.total_gross), ZERO), func.count()).where(
                    Invoice.workshop_id == workshop_id,
                    Invoice.issue_date >= from_date,
                    Invoice.issue_date <= to_date,
                )
            )
        ).one()
        return Decimal(row[0]), int(row[1])

    async def paid(self, workshop_id: uuid.UUID, window: TimeWindow) -> Decimal:
        total = await self._session.scalar(
            select(func.coalesce(func.sum(Invoice.total_gross), ZERO)).where(
                Invoice.workshop_id == workshop_id,
                Invoice.paid_at >= window.start,
                Invoice.paid_at < window.end,
            )
        )
        return Decimal(total or ZERO)

    async def invoiced_by_day(
        self,
        workshop_id: uuid.UUID,
        from_date: date,
        to_date: date,
    ) -> dict[date, Decimal]:
        result = await self._session.execute(
            select(Invoice.issue_date, func.sum(Invoice.total_gross))
            .where(
                Invoice.workshop_id == workshop_id,
                Invoice.issue_date >= from_date,
                Invoice.issue_date <= to_date,
            )
            .group_by(Invoice.issue_date)
        )
        return {day: Decimal(total) for day, total in result.all()}

    async def paid_by_day(
        self,
        workshop_id: uuid.UUID,
        window: TimeWindow,
        timezone: str,
    ) -> dict[date, Decimal]:
        local_day = cast(func.timezone(timezone, Invoice.paid_at), Date)
        result = await self._session.execute(
            select(local_day, func.sum(Invoice.total_gross))
            .where(
                Invoice.workshop_id == workshop_id,
                Invoice.paid_at >= window.start,
                Invoice.paid_at < window.end,
            )
            .group_by(local_day)
        )
        return {day: Decimal(total) for day, total in result.all()}

    async def order_counts(self, workshop_id: uuid.UUID, window: TimeWindow) -> OrderCounts:
        closed_in_window = and_(
            ServiceOrder.closed_at >= window.start,
            ServiceOrder.closed_at < window.end,
        )
        row = (
            await self._session.execute(
                select(
                    func.count().filter(
                        ServiceOrder.created_at >= window.start,
                        ServiceOrder.created_at < window.end,
                    ),
                    func.count().filter(
                        closed_in_window, ServiceOrder.status == OrderStatus.COMPLETED
                    ),
                    func.count().filter(
                        closed_in_window, ServiceOrder.status == OrderStatus.CANCELLED
                    ),
                ).where(ServiceOrder.workshop_id == workshop_id)
            )
        ).one()
        return OrderCounts(opened=int(row[0]), completed=int(row[1]), cancelled=int(row[2]))

    async def repair_durations(
        self,
        workshop_id: uuid.UUID,
        window: TimeWindow,
    ) -> RepairDurations:
        hours = cast(
            extract("epoch", ServiceOrder.closed_at - ServiceOrder.created_at), Float
        ) / float(SECONDS_PER_HOUR)
        row = (
            await self._session.execute(
                select(
                    func.avg(hours),
                    func.percentile_cont(MEDIAN_FRACTION).within_group(hours),
                ).where(
                    ServiceOrder.workshop_id == workshop_id,
                    ServiceOrder.status == OrderStatus.COMPLETED,
                    ServiceOrder.closed_at >= window.start,
                    ServiceOrder.closed_at < window.end,
                )
            )
        ).one()
        return RepairDurations(
            average_hours=float(row[0]) if row[0] is not None else None,
            median_hours=float(row[1]) if row[1] is not None else None,
        )

    async def estimate_decisions(
        self,
        workshop_id: uuid.UUID,
        window: TimeWindow,
    ) -> tuple[int, int]:
        row = (
            await self._session.execute(
                select(
                    func.count().filter(Estimate.status == EstimateStatus.ACCEPTED),
                    func.count().filter(Estimate.status == EstimateStatus.REJECTED),
                )
                .join(ServiceOrder, ServiceOrder.id == Estimate.order_id)
                .where(
                    ServiceOrder.workshop_id == workshop_id,
                    Estimate.decided_at >= window.start,
                    Estimate.decided_at < window.end,
                )
            )
        ).one()
        return int(row[0]), int(row[1])

    async def appointment_outcomes(
        self,
        workshop_id: uuid.UUID,
        window: TimeWindow,
    ) -> tuple[int, int]:
        row = (
            await self._session.execute(
                select(
                    func.count().filter(
                        Appointment.status.in_(
                            [AppointmentStatus.CHECKED_IN, AppointmentStatus.NO_SHOW]
                        )
                    ),
                    func.count().filter(Appointment.status == AppointmentStatus.NO_SHOW),
                ).where(
                    Appointment.workshop_id == workshop_id,
                    Appointment.start_at >= window.start,
                    Appointment.start_at < window.end,
                )
            )
        ).one()
        return int(row[0]), int(row[1])

    async def active_appointments(self, workshop_id: uuid.UUID, window: TimeWindow) -> int:
        count = await self._session.scalar(
            select(func.count()).where(
                Appointment.workshop_id == workshop_id,
                Appointment.status.in_(ACTIVE_APPOINTMENT_STATUSES),
                Appointment.start_at >= window.start,
                Appointment.start_at < window.end,
            )
        )
        return int(count or 0)

    async def open_orders_by_status(self, workshop_id: uuid.UUID) -> dict[OrderStatus, int]:
        result = await self._session.execute(
            select(ServiceOrder.status, func.count())
            .where(
                ServiceOrder.workshop_id == workshop_id,
                ServiceOrder.status.not_in(CLOSED_ORDER_STATUSES),
            )
            .group_by(ServiceOrder.status)
        )
        return {status: int(count) for status, count in result.all()}

    async def unassigned_open_orders(self, workshop_id: uuid.UUID) -> int:
        count = await self._session.scalar(
            select(func.count()).where(
                ServiceOrder.workshop_id == workshop_id,
                ServiceOrder.status.not_in(CLOSED_ORDER_STATUSES),
                ServiceOrder.mechanic_id.is_(None),
            )
        )
        return int(count or 0)

    async def mechanic_workload(
        self,
        workshop_id: uuid.UUID,
        window: TimeWindow,
    ) -> Sequence[MechanicRow]:
        is_open = ServiceOrder.status.not_in(CLOSED_ORDER_STATUSES)
        completed_in_window = and_(
            ServiceOrder.status == OrderStatus.COMPLETED,
            ServiceOrder.closed_at >= window.start,
            ServiceOrder.closed_at < window.end,
        )
        result = await self._session.execute(
            select(
                User.id,
                User.full_name,
                func.count(ServiceOrder.id).filter(is_open),
                func.count(ServiceOrder.id).filter(completed_in_window),
            )
            .join(WorkshopMember, WorkshopMember.user_id == User.id)
            .outerjoin(
                ServiceOrder,
                and_(
                    ServiceOrder.mechanic_id == User.id,
                    ServiceOrder.workshop_id == workshop_id,
                ),
            )
            .where(
                WorkshopMember.workshop_id == workshop_id,
                User.role == UserRole.MECHANIC,
                User.is_active.is_(True),
            )
            .group_by(User.id, User.full_name)
            .order_by(User.full_name)
        )
        return [
            MechanicRow(
                mechanic_id=user_id,
                full_name=full_name,
                open_orders=int(open_orders),
                completed_orders=int(completed_orders),
            )
            for user_id, full_name, open_orders, completed_orders in result.all()
        ]

    async def top_services(
        self,
        workshop_id: uuid.UUID,
        window: TimeWindow,
        limit: int,
    ) -> Sequence[ServiceRow]:
        completed = func.count(ServiceOrder.id)
        invoiced = func.coalesce(func.sum(Invoice.total_gross), ZERO)
        result = await self._session.execute(
            select(ServiceType.id, ServiceType.name, completed, invoiced)
            .join(Appointment, Appointment.service_type_id == ServiceType.id)
            .join(ServiceOrder, ServiceOrder.appointment_id == Appointment.id)
            .outerjoin(Invoice, Invoice.order_id == ServiceOrder.id)
            .where(
                ServiceOrder.workshop_id == workshop_id,
                ServiceOrder.status == OrderStatus.COMPLETED,
                ServiceOrder.closed_at >= window.start,
                ServiceOrder.closed_at < window.end,
            )
            .group_by(ServiceType.id, ServiceType.name)
            .order_by(completed.desc(), invoiced.desc(), ServiceType.name)
            .limit(limit)
        )
        return [
            ServiceRow(
                service_type_id=service_type_id,
                name=name,
                completed_orders=int(count),
                invoiced_gross=Decimal(total),
            )
            for service_type_id, name, count, total in result.all()
        ]

    async def outstanding(self, workshop_id: uuid.UUID) -> tuple[Decimal, int]:
        row = (
            await self._session.execute(
                select(func.coalesce(func.sum(Invoice.total_gross), ZERO), func.count()).where(
                    Invoice.workshop_id == workshop_id,
                    Invoice.status == InvoiceStatus.ISSUED,
                )
            )
        ).one()
        return Decimal(row[0]), int(row[1])

    async def low_stock_parts(self, workshop_id: uuid.UUID) -> int:
        count = await self._session.scalar(
            select(func.count()).where(
                Part.workshop_id == workshop_id,
                Part.is_active.is_(True),
                Part.quantity < Part.min_quantity,
            )
        )
        return int(count or 0)
