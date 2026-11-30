import uuid
from collections.abc import Sequence
from dataclasses import dataclass

from fastapi import status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import AppError, ConflictError, ErrorCode, NotFoundError
from app.core.logging import get_logger
from app.core.storage import ObjectStorage
from app.core.time import utc_now
from app.models.chat import AttachmentVariant, MessageAttachment, OrderMessage
from app.models.enums import AttachmentStatus, UserRole
from app.models.service_order import ServiceOrder
from app.models.user import User
from app.models.workshop import Workshop
from app.repositories.chat_repository import ChatRepository
from app.repositories.order_repository import OrderRepository
from app.repositories.workshop_repository import WorkshopRepository
from app.schemas.chat import (
    AttachmentRead,
    AttachmentUploadRead,
    AttachmentUploadRequest,
    ChatPage,
    MessageCreate,
    MessageRead,
    PresignedUploadRead,
)
from app.schemas.order import OrderPerson
from app.services.notification_service import NotificationService
from app.services.order_service import order_not_found
from app.services.order_workflow import is_closed
from app.services.outbox import Outbox
from app.ws.events import chat_changed_events

MAX_PENDING_UPLOADS_PER_ORDER = 20

logger = get_logger()


@dataclass(frozen=True)
class ChatViewer:
    user: User
    is_client: bool


def message_not_found() -> NotFoundError:
    return NotFoundError("Message not found")


class ChatService:
    def __init__(
        self,
        session: AsyncSession,
        settings: Settings,
        storage: ObjectStorage,
        outbox: Outbox,
    ) -> None:
        self._session = session
        self._settings = settings
        self._storage = storage
        self._outbox = outbox
        self._chat = ChatRepository(session)
        self._orders = OrderRepository(session)
        self._workshops = WorkshopRepository(session)
        self._notifications = NotificationService(session, outbox)

    async def list_for_client(
        self,
        client: User,
        order_id: uuid.UUID,
        *,
        before: uuid.UUID | None,
        limit: int,
    ) -> ChatPage:
        order = await self._client_order(client, order_id)
        return await self._list(order, ChatViewer(client, is_client=True), before, limit)

    async def list_for_staff(
        self,
        workshop: Workshop,
        user: User,
        order_id: uuid.UUID,
        *,
        before: uuid.UUID | None,
        limit: int,
    ) -> ChatPage:
        order = await self._staff_order(workshop, order_id)
        return await self._list(order, ChatViewer(user, is_client=False), before, limit)

    async def request_upload_for_client(
        self,
        client: User,
        order_id: uuid.UUID,
        request: AttachmentUploadRequest,
    ) -> AttachmentUploadRead:
        order = await self._client_order(client, order_id)
        return await self._request_upload(order, client, request)

    async def request_upload_for_staff(
        self,
        workshop: Workshop,
        user: User,
        order_id: uuid.UUID,
        request: AttachmentUploadRequest,
    ) -> AttachmentUploadRead:
        order = await self._staff_order(workshop, order_id)
        return await self._request_upload(order, user, request)

    async def send_for_client(
        self,
        client: User,
        order_id: uuid.UUID,
        payload: MessageCreate,
    ) -> MessageRead:
        order = await self._client_order(client, order_id)
        return await self._send(order, ChatViewer(client, is_client=True), payload)

    async def send_for_staff(
        self,
        workshop: Workshop,
        user: User,
        order_id: uuid.UUID,
        payload: MessageCreate,
    ) -> MessageRead:
        order = await self._staff_order(workshop, order_id)
        return await self._send(order, ChatViewer(user, is_client=False), payload)

    async def mark_read_for_client(self, client: User, order_id: uuid.UUID) -> None:
        order = await self._client_order(client, order_id)
        await self._mark_read(order, client)

    async def mark_read_for_staff(
        self,
        workshop: Workshop,
        user: User,
        order_id: uuid.UUID,
    ) -> None:
        order = await self._staff_order(workshop, order_id)
        await self._mark_read(order, user)

    async def _client_order(self, client: User, order_id: uuid.UUID) -> ServiceOrder:
        order = await self._orders.get_detailed_for_client(client.id, order_id)
        if order is None:
            raise order_not_found()
        return order

    async def _staff_order(self, workshop: Workshop, order_id: uuid.UUID) -> ServiceOrder:
        order = await self._orders.get_detailed(order_id)
        if order is None or order.workshop_id != workshop.id:
            raise order_not_found()
        return order

    async def _list(
        self,
        order: ServiceOrder,
        viewer: ChatViewer,
        before_id: uuid.UUID | None,
        limit: int,
    ) -> ChatPage:
        before = None
        if before_id is not None:
            before = await self._chat.get_message(order.id, before_id)
            if before is None:
                raise message_not_found()
        messages, has_more = await self._chat.list_messages(order.id, before=before, limit=limit)
        last_read_at = await self._chat.get_last_read_at(order.id, viewer.user.id)
        return ChatPage(
            items=[await self._present(message, viewer) for message in messages],
            has_more=has_more,
            unread_count=await self._chat.count_unread(order.id, viewer.user.id, last_read_at),
            last_read_at=last_read_at,
            can_write=not is_closed(order.status),
        )

    async def _request_upload(
        self,
        order: ServiceOrder,
        uploader: User,
        request: AttachmentUploadRequest,
    ) -> AttachmentUploadRead:
        self._ensure_open(order)
        max_bytes = self._settings.attachment_max_bytes
        if request.size_bytes > max_bytes:
            raise AppError(
                ErrorCode.ATTACHMENT_TOO_LARGE,
                "The photo is larger than allowed",
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                details={"max_bytes": max_bytes},
            )
        pending = await self._chat.count_pending_uploads(order.id, uploader.id)
        if pending >= MAX_PENDING_UPLOADS_PER_ORDER:
            raise ConflictError(
                ErrorCode.ATTACHMENT_LIMIT_REACHED,
                "Send or wait for the photos that are already uploaded",
            )
        attachment = MessageAttachment(
            id=uuid.uuid4(),
            order_id=order.id,
            uploaded_by_id=uploader.id,
            status=AttachmentStatus.PENDING_UPLOAD,
            content_type=request.content_type,
            file_name=request.file_name,
            size_bytes=request.size_bytes,
        )
        self._chat.add_attachment(attachment)
        await self._session.commit()
        expires_in = self._settings.attachment_upload_ttl_seconds
        presigned = await self._storage.presign_upload(
            key=attachment.storage_key(AttachmentVariant.ORIGINAL),
            content_type=request.content_type.value,
            max_bytes=max_bytes,
            expires_in=expires_in,
        )
        logger.info(
            "chat_upload_requested", order_id=str(order.id), attachment_id=str(attachment.id)
        )
        return AttachmentUploadRead(
            attachment_id=attachment.id,
            upload=PresignedUploadRead(url=presigned.url, fields=presigned.fields),
            expires_in_seconds=expires_in,
            max_bytes=max_bytes,
        )

    async def _send(
        self,
        order: ServiceOrder,
        viewer: ChatViewer,
        payload: MessageCreate,
    ) -> MessageRead:
        self._ensure_open(order)
        attachments = await self._claim_attachments(order, viewer.user, payload.attachment_ids)
        now = utc_now()
        message = OrderMessage(
            id=uuid.uuid4(),
            order_id=order.id,
            author_id=viewer.user.id,
            sent_by_client=viewer.is_client,
            body=payload.body,
            created_at=now,
        )
        self._chat.add_message(message)
        await self._session.flush()
        for position, attachment in enumerate(attachments):
            attachment.message_id = message.id
            attachment.position = position
            attachment.status = AttachmentStatus.PROCESSING
            self._outbox.add_attachment_processing(attachment.id)
        await self._chat.save_last_read_at(order.id, viewer.user.id, now)
        await self._notifications.stage_order_message(
            order,
            viewer.user,
            await self._recipients(order, viewer),
            for_staff=viewer.is_client,
        )
        self._stage_chat_event(order)
        await self._session.commit()
        await self._outbox.flush()
        logger.info(
            "chat_message_sent",
            order_id=str(order.id),
            message_id=str(message.id),
            attachments=len(attachments),
        )
        detailed = await self._chat.get_message_detailed(message.id)
        if detailed is None:
            raise message_not_found()
        return await self._present(detailed, viewer)

    async def _claim_attachments(
        self,
        order: ServiceOrder,
        uploader: User,
        attachment_ids: Sequence[uuid.UUID],
    ) -> list[MessageAttachment]:
        locked = await self._chat.lock_pending_attachments(order.id, uploader.id, attachment_ids)
        by_id = {attachment.id: attachment for attachment in locked}
        if len(by_id) != len(attachment_ids):
            raise ConflictError(
                ErrorCode.ATTACHMENT_NOT_AVAILABLE,
                "A photo was already sent or does not belong to this conversation",
            )
        ordered = [by_id[attachment_id] for attachment_id in attachment_ids]
        for attachment in ordered:
            stored = await self._storage.stat(attachment.storage_key(AttachmentVariant.ORIGINAL))
            if stored is None or stored.size > self._settings.attachment_max_bytes:
                raise ConflictError(
                    ErrorCode.ATTACHMENT_NOT_UPLOADED,
                    "A photo has not finished uploading",
                )
            attachment.size_bytes = stored.size
        return ordered

    async def _recipients(self, order: ServiceOrder, viewer: ChatViewer) -> list[uuid.UUID]:
        if not viewer.is_client:
            recipients = [order.appointment.client_id]
        elif order.mechanic_id is not None:
            recipients = [order.mechanic_id]
        else:
            members = await self._workshops.list_members(order.workshop_id)
            recipients = [user.id for user, _ in members if user.role is UserRole.MANAGER]
        return [recipient for recipient in recipients if recipient != viewer.user.id]

    async def _mark_read(self, order: ServiceOrder, user: User) -> None:
        await self._chat.save_last_read_at(order.id, user.id, utc_now())
        await self._notifications.mark_order_messages_read(user, order)
        await self._session.commit()

    async def _present(self, message: OrderMessage, viewer: ChatViewer) -> MessageRead:
        return MessageRead(
            id=message.id,
            body=message.body,
            sent_by_client=message.sent_by_client,
            is_own=message.author_id == viewer.user.id,
            author=OrderPerson.model_validate(message.author) if message.author else None,
            created_at=message.created_at,
            attachments=[await self._present_attachment(item) for item in message.attachments],
        )

    async def _present_attachment(self, attachment: MessageAttachment) -> AttachmentRead:
        image_url = thumbnail_url = None
        if attachment.status is AttachmentStatus.READY:
            expires_in = self._settings.attachment_download_ttl_seconds
            image_url = await self._storage.presign_download(
                key=attachment.storage_key(AttachmentVariant.IMAGE),
                expires_in=expires_in,
            )
            thumbnail_url = await self._storage.presign_download(
                key=attachment.storage_key(AttachmentVariant.THUMBNAIL),
                expires_in=expires_in,
            )
        return AttachmentRead(
            id=attachment.id,
            status=attachment.status,
            content_type=attachment.content_type,
            file_name=attachment.file_name,
            width=attachment.width,
            height=attachment.height,
            image_url=image_url,
            thumbnail_url=thumbnail_url,
        )

    def _stage_chat_event(self, order: ServiceOrder) -> None:
        for channel, event in chat_changed_events(
            order.id,
            order.workshop_id,
            order.appointment.client_id,
        ):
            self._outbox.add_event(channel, event)

    @staticmethod
    def _ensure_open(order: ServiceOrder) -> None:
        if is_closed(order.status):
            raise ConflictError(ErrorCode.ORDER_CLOSED, "Closed orders cannot be discussed")
