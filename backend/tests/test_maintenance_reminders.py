from datetime import timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.email import EmailRenderer
from app.models.enums import MaintenanceKind, NotificationType
from app.models.notification import Notification
from app.models.service_book import VehicleServiceEntry
from app.models.user import User
from app.models.vehicle import Vehicle
from app.services.maintenance_reminders import MaintenanceReminders
from app.services.service_book_service import local_today
from app.ws.events import RealtimeEventType, user_channel
from tests.factories import create_user, create_vehicle
from tests.fakes import FakeEmailSender, FakeEventPublisher


@pytest.fixture
def email_sender() -> FakeEmailSender:
    return FakeEmailSender()


@pytest.fixture
def reminders(
    db_session: AsyncSession,
    email_sender: FakeEmailSender,
    event_publisher: FakeEventPublisher,
) -> MaintenanceReminders:
    session_factory = async_sessionmaker(
        bind=db_session.bind,
        expire_on_commit=False,
        join_transaction_mode="create_savepoint",
    )
    return MaintenanceReminders(
        session_factory=session_factory,
        email_renderer=EmailRenderer(),
        email_sender=email_sender,
        publisher=event_publisher,
    )


async def owner_with_overdue_oil_change(db_session: AsyncSession) -> tuple[User, Vehicle]:
    owner = await create_user(db_session, email="anna.lewandowska@example.com")
    vehicle = await create_vehicle(db_session, owner, mileage_km=101_000)
    db_session.add(
        VehicleServiceEntry(
            vehicle_id=vehicle.id,
            performed_on=local_today() - timedelta(days=90),
            mileage_km=85_000,
            maintenance_kind=MaintenanceKind.OIL_CHANGE,
            description="Wymiana oleju i filtra",
        )
    )
    await db_session.commit()
    return owner, vehicle


async def test_due_maintenance_is_reminded_once_per_cycle(
    db_session: AsyncSession,
    reminders: MaintenanceReminders,
    email_sender: FakeEmailSender,
    event_publisher: FakeEventPublisher,
) -> None:
    owner, vehicle = await owner_with_overdue_oil_change(db_session)
    await create_vehicle(
        db_session,
        await create_user(db_session, email="bez.historii@example.com"),
        plate_number="KR 12345",
    )

    first_run = await reminders.send_due()
    second_run = await reminders.send_due()

    assert first_run == 1
    assert second_run == 0
    notifications = (
        (await db_session.execute(select(Notification).where(Notification.user_id == owner.id)))
        .scalars()
        .all()
    )
    assert [item.type for item in notifications] == [NotificationType.MAINTENANCE_DUE]
    payload = notifications[0].payload
    assert payload["vehicle_id"] == str(vehicle.id)
    assert payload["kind"] == "OIL_CHANGE"
    assert payload["state"] == "OVERDUE"
    assert payload["due_mileage_km"] == 100_000
    assert payload["vehicle"] == f"Toyota Corolla, {vehicle.plate_number}"
    assert [sent.recipient for sent in email_sender.sent] == [owner.email]
    email = email_sender.sent[0].email
    assert email.subject.startswith("Termin minął: wymiana oleju")
    assert email.subject.endswith(f"Toyota Corolla, {vehicle.plate_number}")
    assert "Przy przebiegu: 100" in email.text_body
    assert [item.channel for item in event_publisher.published] == [user_channel(owner.id)]
    assert event_publisher.published[0].event.type is RealtimeEventType.NOTIFICATION_CREATED


async def test_new_service_starts_a_new_cycle(
    db_session: AsyncSession,
    reminders: MaintenanceReminders,
) -> None:
    owner = await create_user(db_session, email="kamil.nowicki@example.com")
    vehicle = await create_vehicle(db_session, owner, mileage_km=60_000)
    db_session.add(
        VehicleServiceEntry(
            vehicle_id=vehicle.id,
            performed_on=local_today() - timedelta(days=400),
            mileage_km=59_000,
            maintenance_kind=MaintenanceKind.AIR_CONDITIONING,
            description="Odgrzybianie i uzupełnienie czynnika",
        )
    )
    await db_session.commit()
    overdue_run = await reminders.send_due()
    db_session.add(
        VehicleServiceEntry(
            vehicle_id=vehicle.id,
            performed_on=local_today() - timedelta(days=345),
            mileage_km=60_000,
            maintenance_kind=MaintenanceKind.AIR_CONDITIONING,
            description="Serwis klimatyzacji po zakupie auta",
        )
    )
    await db_session.commit()

    due_soon_run = await reminders.send_due()
    repeated_run = await reminders.send_due()

    assert (overdue_run, due_soon_run, repeated_run) == (1, 1, 0)
    states = (
        await db_session.execute(
            select(Notification.payload["state"].astext)
            .where(Notification.user_id == owner.id)
            .order_by(Notification.created_at)
        )
    ).scalars()
    assert sorted(states) == ["DUE_SOON", "OVERDUE"]


async def test_disabled_reminders_are_skipped(
    db_session: AsyncSession,
    reminders: MaintenanceReminders,
    email_sender: FakeEmailSender,
) -> None:
    _, vehicle = await owner_with_overdue_oil_change(db_session)
    vehicle.maintenance_reminders_enabled = False
    await db_session.commit()

    assert await reminders.send_due() == 0
    assert email_sender.sent == []
