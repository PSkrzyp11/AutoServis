import uuid
from collections.abc import Sequence
from dataclasses import dataclass, field

from app.core.email import EmailAttachment, EmailTemplate, RenderedEmail
from app.core.storage import ObjectNotFoundError, PresignedUpload, StoredObject
from app.ws.events import RealtimeEvent


@dataclass(frozen=True)
class PasswordResetEmailJob:
    recipient: str
    full_name: str
    reset_url: str


@dataclass(frozen=True)
class EmailJob:
    template: EmailTemplate
    recipient: str
    context: dict[str, str]


@dataclass
class FakeTaskQueue:
    password_reset_emails: list[PasswordResetEmailJob] = field(default_factory=list)
    emails: list[EmailJob] = field(default_factory=list)
    attachments: list[uuid.UUID] = field(default_factory=list)
    invoices: list[uuid.UUID] = field(default_factory=list)

    async def enqueue_attachment_processing(self, attachment_id: uuid.UUID) -> None:
        self.attachments.append(attachment_id)

    async def enqueue_invoice_rendering(self, invoice_id: uuid.UUID) -> None:
        self.invoices.append(invoice_id)

    async def enqueue_email(
        self,
        *,
        template: EmailTemplate,
        recipient: str,
        context: dict[str, str],
    ) -> None:
        self.emails.append(EmailJob(template=template, recipient=recipient, context=context))

    async def enqueue_password_reset_email(
        self,
        *,
        recipient: str,
        full_name: str,
        reset_url: str,
    ) -> None:
        self.password_reset_emails.append(
            PasswordResetEmailJob(recipient=recipient, full_name=full_name, reset_url=reset_url)
        )


@dataclass(frozen=True)
class SentEmail:
    recipient: str
    email: RenderedEmail
    attachments: tuple[EmailAttachment, ...] = ()


@dataclass
class FakeEmailSender:
    sent: list[SentEmail] = field(default_factory=list)

    async def send(
        self,
        *,
        recipient: str,
        email: RenderedEmail,
        attachments: Sequence[EmailAttachment] = (),
    ) -> None:
        self.sent.append(
            SentEmail(recipient=recipient, email=email, attachments=tuple(attachments))
        )


@dataclass(frozen=True)
class PublishedEvent:
    channel: str
    event: RealtimeEvent


@dataclass
class FakeEventPublisher:
    published: list[PublishedEvent] = field(default_factory=list)

    async def publish(self, channel: str, event: RealtimeEvent) -> None:
        self.published.append(PublishedEvent(channel=channel, event=event))


FAKE_STORAGE_URL = "http://storage.test/attachments"


@dataclass(frozen=True)
class StoredFile:
    data: bytes
    content_type: str


@dataclass(frozen=True)
class UploadPolicy:
    key: str
    content_type: str
    max_bytes: int
    expires_in: int


@dataclass
class FakeObjectStorage:
    files: dict[str, StoredFile] = field(default_factory=dict)
    upload_policies: list[UploadPolicy] = field(default_factory=list)
    deleted: list[str] = field(default_factory=list)

    def put(self, key: str, data: bytes, content_type: str) -> None:
        self.files[key] = StoredFile(data=data, content_type=content_type)

    async def presign_upload(
        self,
        *,
        key: str,
        content_type: str,
        max_bytes: int,
        expires_in: int,
    ) -> PresignedUpload:
        self.upload_policies.append(
            UploadPolicy(
                key=key,
                content_type=content_type,
                max_bytes=max_bytes,
                expires_in=expires_in,
            )
        )
        return PresignedUpload(
            url=FAKE_STORAGE_URL,
            fields={"key": key, "Content-Type": content_type},
        )

    async def presign_download(
        self,
        *,
        key: str,
        expires_in: int,
        download_name: str | None = None,
    ) -> str:
        suffix = f"&name={download_name}" if download_name else ""
        return f"{FAKE_STORAGE_URL}/{key}?expires={expires_in}{suffix}"

    async def stat(self, key: str) -> StoredObject | None:
        stored = self.files.get(key)
        if stored is None:
            return None
        return StoredObject(size=len(stored.data), content_type=stored.content_type)

    async def read(self, key: str) -> bytes:
        stored = self.files.get(key)
        if stored is None:
            raise ObjectNotFoundError(key)
        return stored.data

    async def write(self, *, key: str, data: bytes, content_type: str) -> None:
        self.put(key, data, content_type)

    async def delete(self, keys: Sequence[str]) -> None:
        for key in keys:
            self.files.pop(key, None)
            self.deleted.append(key)
