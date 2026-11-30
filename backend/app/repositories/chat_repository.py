import uuid
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import ColumnElement, delete, func, or_, select, tuple_
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload

from app.models.chat import MessageAttachment, OrderChatRead, OrderMessage
from app.models.enums import AttachmentStatus


class ChatRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    def add_message(self, message: OrderMessage) -> None:
        self._session.add(message)

    def add_attachment(self, attachment: MessageAttachment) -> None:
        self._session.add(attachment)

    async def get_message(
        self,
        order_id: uuid.UUID,
        message_id: uuid.UUID,
    ) -> OrderMessage | None:
        result = await self._session.execute(
            select(OrderMessage).where(
                OrderMessage.id == message_id,
                OrderMessage.order_id == order_id,
            )
        )
        return result.scalar_one_or_none()

    async def get_message_detailed(self, message_id: uuid.UUID) -> OrderMessage | None:
        result = await self._session.execute(
            select(OrderMessage)
            .options(joinedload(OrderMessage.author), selectinload(OrderMessage.attachments))
            .where(OrderMessage.id == message_id)
            .execution_options(populate_existing=True)
        )
        return result.unique().scalar_one_or_none()

    async def list_messages(
        self,
        order_id: uuid.UUID,
        *,
        before: OrderMessage | None,
        limit: int,
    ) -> tuple[list[OrderMessage], bool]:
        conditions: list[ColumnElement[bool]] = [OrderMessage.order_id == order_id]
        if before is not None:
            conditions.append(
                tuple_(OrderMessage.created_at, OrderMessage.id) < (before.created_at, before.id)
            )
        result = await self._session.execute(
            select(OrderMessage)
            .options(joinedload(OrderMessage.author), selectinload(OrderMessage.attachments))
            .where(*conditions)
            .order_by(OrderMessage.created_at.desc(), OrderMessage.id.desc())
            .limit(limit + 1)
        )
        newest_first = list(result.unique().scalars().all())
        has_more = len(newest_first) > limit
        return list(reversed(newest_first[:limit])), has_more

    async def lock_pending_attachments(
        self,
        order_id: uuid.UUID,
        uploader_id: uuid.UUID,
        attachment_ids: Sequence[uuid.UUID],
    ) -> list[MessageAttachment]:
        if not attachment_ids:
            return []
        result = await self._session.execute(
            select(MessageAttachment)
            .where(
                MessageAttachment.id.in_(attachment_ids),
                MessageAttachment.order_id == order_id,
                MessageAttachment.uploaded_by_id == uploader_id,
                MessageAttachment.message_id.is_(None),
                MessageAttachment.status == AttachmentStatus.PENDING_UPLOAD,
            )
            .order_by(MessageAttachment.id)
            .with_for_update()
        )
        return list(result.scalars().all())

    async def count_pending_uploads(self, order_id: uuid.UUID, uploader_id: uuid.UUID) -> int:
        count = await self._session.scalar(
            select(func.count())
            .select_from(MessageAttachment)
            .where(
                MessageAttachment.order_id == order_id,
                MessageAttachment.uploaded_by_id == uploader_id,
                MessageAttachment.status == AttachmentStatus.PENDING_UPLOAD,
            )
        )
        return count or 0

    async def get_attachment_for_update(
        self,
        attachment_id: uuid.UUID,
    ) -> MessageAttachment | None:
        result = await self._session.execute(
            select(MessageAttachment).where(MessageAttachment.id == attachment_id).with_for_update()
        )
        return result.scalar_one_or_none()

    async def list_stale_uploads(
        self,
        created_before: datetime,
        limit: int,
    ) -> Sequence[MessageAttachment]:
        result = await self._session.execute(
            select(MessageAttachment)
            .where(
                MessageAttachment.status == AttachmentStatus.PENDING_UPLOAD,
                MessageAttachment.created_at < created_before,
            )
            .order_by(MessageAttachment.created_at)
            .limit(limit)
            .with_for_update(skip_locked=True)
        )
        return result.scalars().all()

    async def delete_attachments(self, attachment_ids: Sequence[uuid.UUID]) -> None:
        if attachment_ids:
            await self._session.execute(
                delete(MessageAttachment).where(MessageAttachment.id.in_(attachment_ids))
            )

    async def get_last_read_at(self, order_id: uuid.UUID, user_id: uuid.UUID) -> datetime | None:
        return await self._session.scalar(
            select(OrderChatRead.last_read_at).where(
                OrderChatRead.order_id == order_id,
                OrderChatRead.user_id == user_id,
            )
        )

    async def save_last_read_at(
        self,
        order_id: uuid.UUID,
        user_id: uuid.UUID,
        read_at: datetime,
    ) -> None:
        statement = insert(OrderChatRead).values(
            order_id=order_id,
            user_id=user_id,
            last_read_at=read_at,
        )
        await self._session.execute(
            statement.on_conflict_do_update(
                index_elements=[OrderChatRead.order_id, OrderChatRead.user_id],
                set_={"last_read_at": func.greatest(OrderChatRead.last_read_at, read_at)},
            )
        )

    async def count_unread(
        self,
        order_id: uuid.UUID,
        user_id: uuid.UUID,
        since: datetime | None,
    ) -> int:
        conditions: list[ColumnElement[bool]] = [
            OrderMessage.order_id == order_id,
            or_(OrderMessage.author_id.is_(None), OrderMessage.author_id != user_id),
        ]
        if since is not None:
            conditions.append(OrderMessage.created_at > since)
        count = await self._session.scalar(
            select(func.count()).select_from(OrderMessage).where(*conditions)
        )
        return count or 0
