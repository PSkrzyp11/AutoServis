import asyncio
import uuid
from dataclasses import dataclass
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.logging import get_logger
from app.core.storage import ObjectNotFoundError, ObjectStorage
from app.core.time import utc_now
from app.models.appointment import Appointment
from app.models.chat import AttachmentVariant
from app.models.enums import AttachmentStatus
from app.models.service_order import ServiceOrder
from app.repositories.chat_repository import ChatRepository
from app.services.image_processing import (
    OUTPUT_CONTENT_TYPE,
    InvalidImageError,
    ProcessedImage,
    process_image,
)
from app.ws.events import EventPublisher, chat_changed_events

STALE_UPLOAD_BATCH_SIZE = 200

logger = get_logger()


@dataclass(frozen=True)
class ChatParticipants:
    workshop_id: uuid.UUID
    client_id: uuid.UUID


class AttachmentProcessor:
    def __init__(
        self,
        session_factory: async_sessionmaker[AsyncSession],
        storage: ObjectStorage,
        publisher: EventPublisher,
        pending_ttl: timedelta,
    ) -> None:
        self._session_factory = session_factory
        self._storage = storage
        self._publisher = publisher
        self._pending_ttl = pending_ttl

    async def process(self, attachment_id: uuid.UUID) -> AttachmentStatus | None:
        async with self._session_factory() as session:
            attachment = await ChatRepository(session).get_attachment_for_update(attachment_id)
            if attachment is None or attachment.status is not AttachmentStatus.PROCESSING:
                return None
            order_id = attachment.order_id
            original_key = attachment.storage_key(AttachmentVariant.ORIGINAL)
            processed = await self._process(await self._read(original_key))
            if processed is not None:
                await self._storage.write(
                    key=attachment.storage_key(AttachmentVariant.IMAGE),
                    data=processed.image,
                    content_type=OUTPUT_CONTENT_TYPE,
                )
                await self._storage.write(
                    key=attachment.storage_key(AttachmentVariant.THUMBNAIL),
                    data=processed.thumbnail,
                    content_type=OUTPUT_CONTENT_TYPE,
                )
                attachment.width = processed.width
                attachment.height = processed.height
            attachment.status = (
                AttachmentStatus.FAILED if processed is None else AttachmentStatus.READY
            )
            attachment.processed_at = utc_now()
            result = attachment.status
            participants = await self._participants(session, order_id)
            await session.commit()
        await self._storage.delete([original_key])
        await self._announce(order_id, participants)
        logger.info(
            "chat_attachment_processed",
            attachment_id=str(attachment_id),
            status=result.value,
        )
        return result

    async def remove_stale_uploads(self) -> int:
        created_before = utc_now() - self._pending_ttl
        async with self._session_factory() as session:
            chat = ChatRepository(session)
            stale = await chat.list_stale_uploads(created_before, STALE_UPLOAD_BATCH_SIZE)
            keys = [attachment.storage_key(AttachmentVariant.ORIGINAL) for attachment in stale]
            await chat.delete_attachments([attachment.id for attachment in stale])
            await session.commit()
        await self._storage.delete(keys)
        logger.info("chat_stale_uploads_removed", count=len(keys))
        return len(keys)

    async def _read(self, key: str) -> bytes | None:
        try:
            return await self._storage.read(key)
        except ObjectNotFoundError:
            logger.warning("chat_attachment_original_missing", key=key)
            return None

    @staticmethod
    async def _process(original: bytes | None) -> ProcessedImage | None:
        if original is None:
            return None
        try:
            return await asyncio.to_thread(process_image, original)
        except InvalidImageError:
            return None

    @staticmethod
    async def _participants(session: AsyncSession, order_id: uuid.UUID) -> ChatParticipants:
        row = (
            await session.execute(
                select(ServiceOrder.workshop_id, Appointment.client_id)
                .join(Appointment, Appointment.id == ServiceOrder.appointment_id)
                .where(ServiceOrder.id == order_id)
            )
        ).one()
        return ChatParticipants(workshop_id=row.workshop_id, client_id=row.client_id)

    async def _announce(self, order_id: uuid.UUID, participants: ChatParticipants) -> None:
        for channel, event in chat_changed_events(
            order_id,
            participants.workshop_id,
            participants.client_id,
        ):
            await self._publisher.publish(channel, event)
