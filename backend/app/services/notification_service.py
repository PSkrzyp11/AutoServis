import uuid
from collections.abc import Iterable, Sequence

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.email import EmailTemplate
from app.core.errors import NotFoundError
from app.core.time import utc_now
from app.models.enums import EstimateStatus, NotificationType, OrderStatus
from app.models.estimate import Estimate
from app.models.inventory import Part
from app.models.notification import Notification
from app.models.service_order import ServiceOrder
from app.models.user import User
from app.models.workshop import Workshop
from app.repositories.notification_repository import NotificationRepository
from app.schemas.inventory import serialize_quantity
from app.schemas.notification import (
    EstimateDecidedPayload,
    LowStockPayload,
    OrderAssignedPayload,
    OrderMessagePayload,
    OrderStatusChangedPayload,
)
from app.schemas.pagination import PageParams
from app.services.order_notifications import build_order_email_context, describe_vehicle
from app.services.order_workflow import CLIENT_EMAIL_STATUSES
from app.services.outbox import Outbox
from app.ws.events import RealtimeEvent, RealtimeEventType, user_channel


class NotificationService:
    def __init__(self, session: AsyncSession, outbox: Outbox) -> None:
        self._session = session
        self._outbox = outbox
        self._notifications = NotificationRepository(session)

    def stage_order_status_changed(
        self,
        order: ServiceOrder,
        from_status: OrderStatus | None,
        to_status: OrderStatus,
    ) -> None:
        client = order.appointment.client
        payload = OrderStatusChangedPayload(
            order_id=order.id,
            order_number=order.number,
            workshop_name=order.appointment.workshop.name,
            vehicle=describe_vehicle(order),
            from_status=from_status,
            to_status=to_status,
        )
        self._stage(
            client.id, NotificationType.ORDER_STATUS_CHANGED, payload.model_dump(mode="json")
        )
        if to_status in CLIENT_EMAIL_STATUSES:
            self._outbox.add_email(
                EmailTemplate.ORDER_STATUS_CHANGED,
                client.email,
                build_order_email_context(order, to_status),
            )

    def stage_order_assigned(
        self, order: ServiceOrder, mechanic_id: uuid.UUID, actor: User
    ) -> None:
        payload = OrderAssignedPayload(
            order_id=order.id,
            order_number=order.number,
            workshop_id=order.workshop_id,
            vehicle=describe_vehicle(order),
            assigned_by=actor.full_name,
        )
        self._stage(mechanic_id, NotificationType.ORDER_ASSIGNED, payload.model_dump(mode="json"))

    def stage_estimate_decided(
        self,
        order: ServiceOrder,
        estimate: Estimate,
        actor: User,
        recipient_ids: Iterable[uuid.UUID],
    ) -> None:
        payload = EstimateDecidedPayload(
            order_id=order.id,
            order_number=order.number,
            workshop_id=order.workshop_id,
            vehicle=describe_vehicle(order),
            estimate_version=estimate.version,
            accepted=estimate.status is EstimateStatus.ACCEPTED,
            decided_by=actor.full_name,
            on_behalf=estimate.decided_on_behalf,
        )
        for recipient_id in recipient_ids:
            self._stage(
                recipient_id,
                NotificationType.ESTIMATE_DECIDED,
                payload.model_dump(mode="json"),
            )

    def stage_low_stock(self, workshop: Workshop, part: Part, managers: Iterable[User]) -> None:
        payload = LowStockPayload(
            workshop_id=workshop.id,
            part_id=part.id,
            part_name=part.name,
            sku=part.sku,
            unit=part.unit,
            quantity=serialize_quantity(part.quantity),
            min_quantity=serialize_quantity(part.min_quantity),
        )
        for manager in managers:
            self._stage(manager.id, NotificationType.LOW_STOCK, payload.model_dump(mode="json"))
            self._outbox.add_email(
                EmailTemplate.LOW_STOCK,
                manager.email,
                {
                    "full_name": manager.full_name,
                    "workshop_name": workshop.name,
                    "part_name": part.name,
                    "sku": part.sku,
                    "unit": part.unit.value,
                    "quantity": serialize_quantity(part.quantity),
                    "min_quantity": serialize_quantity(part.min_quantity),
                },
            )

    async def stage_order_message(
        self,
        order: ServiceOrder,
        author: User,
        recipient_ids: Iterable[uuid.UUID],
        *,
        for_staff: bool,
    ) -> None:
        payload = OrderMessagePayload(
            order_id=order.id,
            order_number=order.number,
            workshop_id=order.workshop_id,
            vehicle=describe_vehicle(order),
            author=author.full_name,
            for_staff=for_staff,
        )
        for recipient_id in recipient_ids:
            if await self._notifications.has_unread_order_message(recipient_id, order.id):
                continue
            self._stage(
                recipient_id,
                NotificationType.ORDER_MESSAGE,
                payload.model_dump(mode="json"),
            )

    async def mark_order_messages_read(self, user: User, order: ServiceOrder) -> None:
        await self._notifications.mark_order_messages_read(user.id, order.id, utc_now())

    async def list_for_user(
        self,
        user: User,
        *,
        unread_only: bool,
        page: PageParams,
    ) -> tuple[Sequence[Notification], int]:
        return await self._notifications.list_for_user(user.id, unread_only=unread_only, page=page)

    async def count_unread(self, user: User) -> int:
        return await self._notifications.count_unread(user.id)

    async def mark_read(self, user: User, notification_id: uuid.UUID) -> Notification:
        notification = await self._notifications.get_for_user(user.id, notification_id)
        if notification is None:
            raise NotFoundError("Notification not found")
        if notification.read_at is None:
            notification.read_at = utc_now()
            await self._session.commit()
        return notification

    async def mark_all_read(self, user: User) -> None:
        await self._notifications.mark_all_read(user.id, utc_now())
        await self._session.commit()

    def _stage(
        self,
        user_id: uuid.UUID,
        notification_type: NotificationType,
        payload: dict[str, object],
    ) -> None:
        notification = Notification(
            id=uuid.uuid4(),
            user_id=user_id,
            type=notification_type,
            payload=payload,
        )
        self._notifications.add(notification)
        self._outbox.add_event(
            user_channel(user_id),
            RealtimeEvent(type=RealtimeEventType.NOTIFICATION_CREATED, entity_id=notification.id),
        )
