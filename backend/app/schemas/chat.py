import uuid
from datetime import datetime
from typing import Annotated, Self

from pydantic import BaseModel, Field, StringConstraints, field_validator, model_validator

from app.models.chat import ATTACHMENT_FILE_NAME_MAX_LENGTH, MESSAGE_BODY_MAX_LENGTH
from app.models.enums import AttachmentContentType, AttachmentStatus
from app.schemas.order import OrderPerson

MAX_ATTACHMENTS_PER_MESSAGE = 5
DEFAULT_CHAT_PAGE_SIZE = 30
MAX_CHAT_PAGE_SIZE = 100

FileName = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=1,
        max_length=ATTACHMENT_FILE_NAME_MAX_LENGTH,
    ),
]


class AttachmentUploadRequest(BaseModel):
    content_type: AttachmentContentType = Field(description="Type of the photo to upload")
    size_bytes: int = Field(gt=0, description="Size of the file in bytes")
    file_name: FileName = Field(description="Original file name, shown to chat participants")


class PresignedUploadRead(BaseModel):
    url: str = Field(description="Storage URL the file is posted to")
    fields: dict[str, str] = Field(
        description="Form fields to send before the file field in a multipart POST",
    )


class AttachmentUploadRead(BaseModel):
    attachment_id: uuid.UUID
    upload: PresignedUploadRead
    expires_in_seconds: int = Field(description="Time left to upload the file")
    max_bytes: int = Field(description="Largest accepted file size")


class MessageCreate(BaseModel):
    body: str | None = Field(
        default=None,
        max_length=MESSAGE_BODY_MAX_LENGTH,
        description="Text of the message, optional when photos are attached",
    )
    attachment_ids: list[uuid.UUID] = Field(
        default_factory=list,
        max_length=MAX_ATTACHMENTS_PER_MESSAGE,
        description="Uploaded photos to attach, in display order",
    )

    @field_validator("body")
    @classmethod
    def strip_body(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None

    @model_validator(mode="after")
    def require_content(self) -> Self:
        if self.body is None and not self.attachment_ids:
            message = "Write a message or attach at least one photo"
            raise ValueError(message)
        if len(set(self.attachment_ids)) != len(self.attachment_ids):
            message = "Each photo can be attached only once"
            raise ValueError(message)
        return self


class AttachmentRead(BaseModel):
    id: uuid.UUID
    status: AttachmentStatus
    content_type: AttachmentContentType
    file_name: str
    width: int | None
    height: int | None
    image_url: str | None = Field(description="Short lived link to the photo, when ready")
    thumbnail_url: str | None = Field(description="Short lived link to the thumbnail, when ready")


class MessageRead(BaseModel):
    id: uuid.UUID
    body: str | None
    sent_by_client: bool
    is_own: bool = Field(description="Written by the signed in user")
    author: OrderPerson | None
    created_at: datetime
    attachments: list[AttachmentRead]


class ChatPage(BaseModel):
    items: list[MessageRead] = Field(description="Messages from the oldest to the newest")
    has_more: bool = Field(description="Older messages are available")
    unread_count: int = Field(description="Messages from others since the last read")
    last_read_at: datetime | None
    can_write: bool = Field(description="False when the order is closed")
