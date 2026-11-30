import uuid
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.email import EmailRenderer, EmailSender, EmailTemplate
from app.core.logging import get_logger
from app.models.enums import NotificationType
from app.models.notification import Notification
from app.models.service_book import VehicleServiceEntry
from app.models.service_order import ServiceOrder
from app.models.user import User
from app.models.vehicle import Vehicle
from app.repositories.notification_repository import NotificationRepository
from app.repositories.service_book_repository import ReminderClaim, ServiceBookRepository
from app.schemas.notification import MaintenanceDuePayload
from app.services.invoice_notifications import format_date
from app.services.maintenance_schedule import MaintenanceStatus, maintenance_plan
from app.services.service_book_document import format_kilometres
from app.services.service_book_service import local_today, maintenance_events
from app.ws.events import EventPublisher, RealtimeEvent, RealtimeEventType, user_channel

VEHICLE_BATCH_SIZE = 200

logger = get_logger()


@dataclass(frozen=True)
class PendingReminder:
    owner: User
    vehicle_description: str
    status: MaintenanceStatus
    notification_id: uuid.UUID


def describe(vehicle: Vehicle) -> str:
    return f"{vehicle.make} {vehicle.model}, {vehicle.plate_number}"


def email_context(reminder: PendingReminder) -> dict[str, str]:
    status = reminder.status
    return {
        "full_name": reminder.owner.full_name,
        "vehicle": reminder.vehicle_description,
        "kind": status.rule.kind.value,
        "state": status.state.value,
        "due_on": format_date(status.due_on) if status.due_on else "",
        "due_mileage": (
            format_kilometres(status.due_mileage_km) if status.due_mileage_km is not None else ""
        ),
    }


class MaintenanceReminders:
    def __init__(
        self,
        *,
        session_factory: async_sessionmaker[AsyncSession],
        email_renderer: EmailRenderer,
        email_sender: EmailSender,
        publisher: EventPublisher,
    ) -> None:
        self._session_factory = session_factory
        self._email_renderer = email_renderer
        self._email_sender = email_sender
        self._publisher = publisher

    async def send_due(self, today: date | None = None) -> int:
        day = today or local_today()
        sent = 0
        after_id: uuid.UUID | None = None
        while True:
            async with self._session_factory() as session:
                batch = await ServiceBookRepository(session).vehicles_with_reminders(
                    after_id,
                    VEHICLE_BATCH_SIZE,
                )
                if not batch:
                    break
                after_id = batch[-1][0].id
                pending = await self._claim(session, batch, day)
                await session.commit()
            for reminder in pending:
                await self._deliver(reminder)
            sent += len(pending)
        logger.info("maintenance_reminders_sent", count=sent)
        return sent

    async def _claim(
        self,
        session: AsyncSession,
        rows: Sequence[tuple[Vehicle, User]],
        day: date,
    ) -> list[PendingReminder]:
        book = ServiceBookRepository(session)
        vehicle_ids = [vehicle.id for vehicle, _ in rows]
        orders_by_vehicle: dict[uuid.UUID, list[ServiceOrder]] = defaultdict(list)
        for order in await book.completed_orders(vehicle_ids):
            orders_by_vehicle[order.appointment.vehicle_id].append(order)
        entries_by_vehicle: dict[uuid.UUID, list[VehicleServiceEntry]] = defaultdict(list)
        for entry in await book.entries(vehicle_ids):
            entries_by_vehicle[entry.vehicle_id].append(entry)
        notifications = NotificationRepository(session)
        pending: list[PendingReminder] = []
        for vehicle, owner in rows:
            plan = maintenance_plan(
                maintenance_events(orders_by_vehicle[vehicle.id], entries_by_vehicle[vehicle.id]),
                current_mileage_km=vehicle.mileage_km,
                today=day,
            )
            for status in plan:
                if not status.needs_attention:
                    continue
                claimed = await book.claim_reminder(
                    ReminderClaim(
                        vehicle_id=vehicle.id,
                        kind=status.rule.kind,
                        state=status.state,
                        cycle_key=status.cycle_key,
                    )
                )
                if not claimed:
                    continue
                notification = Notification(
                    id=uuid.uuid4(),
                    user_id=owner.id,
                    type=NotificationType.MAINTENANCE_DUE,
                    payload=MaintenanceDuePayload(
                        vehicle_id=vehicle.id,
                        vehicle=describe(vehicle),
                        kind=status.rule.kind,
                        state=status.state,
                        due_on=status.due_on,
                        due_mileage_km=status.due_mileage_km,
                    ).model_dump(mode="json"),
                )
                notifications.add(notification)
                pending.append(
                    PendingReminder(
                        owner=owner,
                        vehicle_description=describe(vehicle),
                        status=status,
                        notification_id=notification.id,
                    )
                )
        return pending

    async def _deliver(self, reminder: PendingReminder) -> None:
        await self._publisher.publish(
            user_channel(reminder.owner.id),
            RealtimeEvent(
                type=RealtimeEventType.NOTIFICATION_CREATED,
                entity_id=reminder.notification_id,
            ),
        )
        email = self._email_renderer.render(EmailTemplate.MAINTENANCE_DUE, email_context(reminder))
        await self._email_sender.send(recipient=reminder.owner.email, email=email)
