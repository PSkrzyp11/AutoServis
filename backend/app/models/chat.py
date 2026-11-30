import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.time import utc_now
from app.models.base import Base, CreatedAtMixin, TimestampMixin, UUIDPrimaryKeyMixin, string_enum
from app.models.enums import AttachmentContentType, AttachmentStatus
from app.models.user import User

MESSAGE_BODY_MAX_LENGTH = 2000
ATTACHMENT_FILE_NAME_MAX_LENGTH = 200
ATTACHMENT_KEY_PREFIX = "orders"


class AttachmentVariant(StrEnum):
    ORIGINAL = "original"
    IMAGE = "image.webp"
    THUMBNAIL = "thumbnail.webp"


class OrderMessage(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    __tablename__ = "order_messages"
    __table_args__ = (Index("ix_order_messages_order_id_created_at", "order_id", "created_at"),)

    order_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("service_orders.id", ondelete="CASCADE"),
    )
    author_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
    )
    sent_by_client: Mapped[bool] = mapped_column(Boolean())
    body: Mapped[str | None] = mapped_column(Text())

    author: Mapped[User | None] = relationship(lazy="raise")
    attachments: Mapped[list["MessageAttachment"]] = relationship(
        back_populates="message",
        lazy="raise",
        order_by="MessageAttachment.position",
    )


class MessageAttachment(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "message_attachments"
    __table_args__ = (
        Index("ix_message_attachments_message_id", "message_id"),
        Index("ix_message_attachments_status_created_at", "status", "created_at"),
        Index("ix_message_attachments_order_id_uploaded_by_id", "order_id", "uploaded_by_id"),
        CheckConstraint("size_bytes > 0", name="size_positive"),
    )

    order_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("service_orders.id", ondelete="CASCADE"),
    )
    uploaded_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
    )
    message_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("order_messages.id", ondelete="CASCADE"),
    )
    status: Mapped[AttachmentStatus] = mapped_column(
        string_enum(AttachmentStatus, "attachment_status"),
        default=AttachmentStatus.PENDING_UPLOAD,
    )
    content_type: Mapped[AttachmentContentType] = mapped_column(
        string_enum(AttachmentContentType, "attachment_content_type"),
    )
    file_name: Mapped[str] = mapped_column(String(ATTACHMENT_FILE_NAME_MAX_LENGTH))
    size_bytes: Mapped[int] = mapped_column(BigInteger())
    position: Mapped[int | None] = mapped_column(SmallInteger())
    width: Mapped[int | None] = mapped_column(Integer())
    height: Mapped[int | None] = mapped_column(Integer())
    processed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    message: Mapped[OrderMessage | None] = relationship(
        back_populates="attachments",
        lazy="raise",
    )

    def storage_key(self, variant: AttachmentVariant) -> str:
        return f"{ATTACHMENT_KEY_PREFIX}/{self.order_id}/attachments/{self.id}/{variant.value}"


class OrderChatRead(Base):
    __tablename__ = "order_chat_reads"

    order_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("service_orders.id", ondelete="CASCADE"),
        primary_key=True,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    last_read_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        server_default=func.now(),
    )
