from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

import pytest
from fastapi import status
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.models.appointment import Appointment
from app.models.enums import (
    AppointmentStatus,
    EstimateStatus,
    InvoiceStatus,
    MaintenanceKind,
    PaymentMethod,
    UserRole,
)
from app.models.estimate import Estimate
from app.models.invoice import Invoice
from app.models.service_order import ServiceOrder
from app.models.workshop import Workshop
from app.schemas.dashboard import DashboardPeriod, SeriesGranularity
from app.services.dashboard_service import (
    previous_period,
    resolve_period,
    revenue_series,
    series_granularity,
    share,
)
from tests.factories import (
    assign_member,
    bearer,
    create_bay,
    create_part,
    create_service_type,
    create_user,
    create_workshop,
    login,
)
from tests.order_helpers import OrderSetup, build_order_setup
from tests.service_book_helpers import insert_completed_order

WARSAW = ZoneInfo("Europe/Warsaw")
TODAY = date(2026, 12, 1)
LARGE_INVOICE = Decimal("1230.00")
SMALL_INVOICE = Decimal("369.00")
OLD_INVOICE = Decimal("615.00")


def test_period_defaults_to_last_30_days_and_validates_bounds() -> None:
    period = resolve_period(None, None, TODAY)

    assert period == DashboardPeriod(from_date=date(2026, 11, 2), to_date=TODAY)
    assert previous_period(period) == DashboardPeriod(
        from_date=date(2026, 10, 3), to_date=date(2026, 11, 1)
    )
    with pytest.raises(AppError) as reversed_range:
        resolve_period(TODAY, date(2026, 11, 30), TODAY)
    with pytest.raises(AppError) as too_long:
        resolve_period(date(2025, 1, 1), TODAY, TODAY)
    assert reversed_range.value.details == {
        "fields": [{"field": "to_date", "code": "before_from_date"}]
    }
    assert too_long.value.details == {"fields": [{"field": "from_date", "code": "period_too_long"}]}


def test_series_is_daily_up_to_31_days_then_weekly_from_mondays() -> None:
    month = DashboardPeriod(from_date=date(2026, 11, 1), to_date=date(2026, 12, 1))
    quarter = DashboardPeriod(from_date=date(2026, 11, 5), to_date=date(2026, 12, 1))
    longer = DashboardPeriod(from_date=date(2026, 10, 29), to_date=date(2026, 12, 1))

    daily = revenue_series(
        quarter,
        series_granularity(quarter),
        {date(2026, 11, 5): Decimal("100.00")},
        {date(2026, 11, 6): Decimal("40.00")},
    )
    weekly = revenue_series(
        longer,
        series_granularity(longer),
        {
            date(2026, 10, 29): Decimal(10),
            date(2026, 11, 2): Decimal(5),
            date(2026, 11, 8): Decimal(1),
        },
        {},
    )

    assert series_granularity(month) is SeriesGranularity.DAY
    assert series_granularity(longer) is SeriesGranularity.WEEK
    assert len(daily) == 27
    assert daily[0].invoiced_gross == Decimal("100.00")
    assert daily[1].paid_gross == Decimal("40.00")
    assert daily[2].invoiced_gross == Decimal(0)
    assert [point.period_start for point in weekly[:3]] == [
        date(2026, 10, 29),
        date(2026, 11, 2),
        date(2026, 11, 9),
    ]
    assert weekly[0].invoiced_gross == Decimal(10)
    assert weekly[1].invoiced_gross == Decimal(6)


def test_share_is_empty_without_a_base() -> None:
    assert share(1, 3) == 0.3333
    assert share(0, 0) is None


@pytest.fixture
async def setup(client: AsyncClient, db_session: AsyncSession) -> OrderSetup:
    order_setup = await build_order_setup(client, db_session)
    order_setup.appointment.status = AppointmentStatus.CANCELLED
    await db_session.commit()
    return order_setup


def dashboard_url(workshop: Workshop) -> str:
    return f"/api/v1/workshops/{workshop.id}/dashboard"


async def add_invoice(
    db_session: AsyncSession,
    order: ServiceOrder,
    *,
    total: Decimal,
    paid: bool,
) -> None:
    closed_at = order.closed_at or order.status_changed_at
    issued_on = closed_at.astimezone(WARSAW).date()
    db_session.add(
        Invoice(
            workshop_id=order.workshop_id,
            order_id=order.id,
            number=f"FV/TEST/{order.id.hex[:8]}",
            status=InvoiceStatus.PAID if paid else InvoiceStatus.ISSUED,
            issue_date=issued_on,
            sale_date=issued_on,
            due_date=issued_on + timedelta(days=7),
            seller_name="Auto Serwis Mokotów",
            seller_tax_id="5252389141",
            seller_street="ul. Puławska 145",
            seller_postal_code="02-715",
            seller_city="Warszawa",
            seller_phone="+48 22 100 20 30",
            seller_email="biuro@example.com",
            buyer_name="Magdalena Jankowska",
            buyer_email="magdalena.jankowska@example.com",
            total_net=(total / Decimal("1.23")).quantize(Decimal("0.01")),
            total_vat=total - (total / Decimal("1.23")).quantize(Decimal("0.01")),
            total_gross=total,
            payment_method=PaymentMethod.CARD if paid else None,
            paid_at=closed_at if paid else None,
        )
    )
    await db_session.commit()


async def add_estimate(
    db_session: AsyncSession,
    order: ServiceOrder,
    estimate_status: EstimateStatus,
) -> None:
    db_session.add(
        Estimate(
            order_id=order.id,
            version=1,
            status=estimate_status,
            sent_at=order.created_at,
            decided_at=order.created_at + timedelta(hours=1),
        )
    )
    await db_session.commit()


async def add_appointment(
    db_session: AsyncSession,
    setup: OrderSetup,
    *,
    day: date,
    appointment_status: AppointmentStatus,
) -> None:
    bay = await create_bay(db_session, setup.workshop, name=f"Stanowisko {day.isoformat()}")
    service_type = await create_service_type(
        db_session, setup.workshop, name=f"Wizyta {day.isoformat()}"
    )
    start_at = datetime.combine(day, time(12, 0), tzinfo=WARSAW).astimezone(UTC)
    db_session.add(
        Appointment(
            workshop_id=setup.workshop.id,
            bay_id=bay.id,
            vehicle_id=setup.vehicle.id,
            client_id=setup.client_user.id,
            service_type_id=service_type.id,
            start_at=start_at,
            end_at=start_at + timedelta(hours=1),
            status=appointment_status,
        )
    )
    await db_session.commit()


async def test_dashboard_sums_the_period_and_compares_with_the_previous_one(
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
) -> None:
    large = await insert_completed_order(
        db_session,
        setup.workshop,
        setup.vehicle,
        setup.client_user,
        days_ago=3,
        maintenance_kind=MaintenanceKind.OIL_CHANGE,
        intake_mileage_km=80_000,
    )
    small = await insert_completed_order(
        db_session,
        setup.workshop,
        setup.vehicle,
        setup.client_user,
        days_ago=5,
        maintenance_kind=None,
        intake_mileage_km=79_800,
    )
    old = await insert_completed_order(
        db_session,
        setup.workshop,
        setup.vehicle,
        setup.client_user,
        days_ago=40,
        maintenance_kind=None,
        intake_mileage_km=78_000,
    )
    large.mechanic_id = setup.mechanic.id
    await db_session.commit()
    await add_invoice(db_session, large, total=LARGE_INVOICE, paid=True)
    await add_invoice(db_session, small, total=SMALL_INVOICE, paid=False)
    await add_invoice(db_session, old, total=OLD_INVOICE, paid=True)
    await add_estimate(db_session, large, EstimateStatus.ACCEPTED)
    await add_estimate(db_session, small, EstimateStatus.REJECTED)
    today = datetime.now(WARSAW).date()
    await add_appointment(
        db_session,
        setup,
        day=today - timedelta(days=2),
        appointment_status=AppointmentStatus.NO_SHOW,
    )
    await add_appointment(
        db_session, setup, day=today, appointment_status=AppointmentStatus.SCHEDULED
    )
    await add_appointment(
        db_session,
        setup,
        day=today + timedelta(days=1),
        appointment_status=AppointmentStatus.SCHEDULED,
    )
    await create_part(
        db_session, setup.workshop, sku="KLOCKI", name="Klocki", quantity="1", min_quantity="4"
    )
    await create_part(
        db_session, setup.workshop, sku="OLEJ", name="Olej", quantity="20", min_quantity="5"
    )

    response = await client.get(dashboard_url(setup.workshop), headers=bearer(setup.manager_token))

    assert response.status_code == status.HTTP_200_OK, response.text
    body = response.json()
    current = body["current"]
    assert current["revenue"] == {
        "invoiced_gross": "1599.00",
        "invoice_count": 2,
        "paid_gross": "1230.00",
    }
    assert current["orders"] == {
        "opened": 2,
        "completed": 2,
        "cancelled": 0,
        "average_repair_hours": 4.0,
        "median_repair_hours": 4.0,
    }
    assert current["estimates"] == {"accepted": 1, "rejected": 1, "acceptance_rate": 0.5}
    assert current["appointments"] == {"finished": 3, "no_show": 1, "no_show_rate": 0.3333}
    assert body["previous"]["revenue"]["invoiced_gross"] == "615.00"
    assert body["previous"]["orders"]["completed"] == 1
    assert body["granularity"] == "DAY"
    assert len(body["revenue_series"]) == 30
    assert sum(Decimal(point["invoiced_gross"]) for point in body["revenue_series"]) == Decimal(
        "1599.00"
    )
    assert [service["invoiced_gross"] for service in body["top_services"]] == [
        "1230.00",
        "369.00",
    ]
    workload = {row["full_name"]: row for row in body["mechanics"]}
    assert workload[setup.mechanic.full_name]["completed_orders"] == 1
    assert workload[setup.other_mechanic.full_name]["completed_orders"] == 0
    snapshot = body["snapshot"]
    assert snapshot["outstanding_gross"] == "369.00"
    assert snapshot["outstanding_count"] == 1
    assert snapshot["appointments_today"] == 1
    assert snapshot["appointments_tomorrow"] == 1
    assert snapshot["low_stock_parts"] == 1
    assert all(item["count"] == 0 for item in snapshot["open_orders_by_status"])
    assert len(snapshot["open_orders_by_status"]) == 6


async def test_dashboard_is_for_managers_of_the_workshop(
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
) -> None:
    other_workshop = await create_workshop(db_session, name="Garaż Praga")
    other_manager = await create_user(
        db_session, email="kierownik.praga@example.com", role=UserRole.MANAGER
    )
    await assign_member(db_session, other_workshop, other_manager)
    other_token = await login(client, other_manager.email)
    url = dashboard_url(setup.workshop)

    as_mechanic = await client.get(url, headers=bearer(setup.mechanic_token))
    as_client = await client.get(url, headers=bearer(setup.client_token))
    as_other_manager = await client.get(url, headers=bearer(other_token))
    reversed_range = await client.get(
        url,
        headers=bearer(setup.manager_token),
        params={"from_date": "2026-11-30", "to_date": "2026-11-01"},
    )
    long_range = await client.get(
        url,
        headers=bearer(setup.manager_token),
        params={"from_date": "2026-01-01", "to_date": "2026-12-01"},
    )

    assert as_mechanic.status_code == status.HTTP_403_FORBIDDEN
    assert as_client.status_code == status.HTTP_403_FORBIDDEN
    assert as_other_manager.status_code == status.HTTP_403_FORBIDDEN
    assert reversed_range.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT
    assert long_range.status_code == status.HTTP_200_OK
    assert long_range.json()["granularity"] == "WEEK"
