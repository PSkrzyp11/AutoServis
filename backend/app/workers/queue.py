import uuid
from enum import StrEnum
from typing import Protocol

from arq.connections import ArqRedis

from app.core.email import EmailTemplate


class TaskName(StrEnum):
    SEND_PASSWORD_RESET_EMAIL = "send_password_reset_email"
    SEND_EMAIL = "send_email"
    PROCESS_ATTACHMENT = "process_attachment"
    RENDER_INVOICE = "render_invoice"


def attachment_job_id(attachment_id: uuid.UUID) -> str:
    return f"{TaskName.PROCESS_ATTACHMENT.value}:{attachment_id}"


def invoice_job_id(invoice_id: uuid.UUID) -> str:
    return f"{TaskName.RENDER_INVOICE.value}:{invoice_id}"


class TaskQueue(Protocol):
    async def enqueue_password_reset_email(
        self,
        *,
        recipient: str,
        full_name: str,
        reset_url: str,
    ) -> None: ...

    async def enqueue_email(
        self,
        *,
        template: EmailTemplate,
        recipient: str,
        context: dict[str, str],
    ) -> None: ...

    async def enqueue_attachment_processing(self, attachment_id: uuid.UUID) -> None: ...

    async def enqueue_invoice_rendering(self, invoice_id: uuid.UUID) -> None: ...


class ArqTaskQueue:
    def __init__(self, pool: ArqRedis) -> None:
        self._pool = pool

    async def enqueue_password_reset_email(
        self,
        *,
        recipient: str,
        full_name: str,
        reset_url: str,
    ) -> None:
        await self._pool.enqueue_job(
            TaskName.SEND_PASSWORD_RESET_EMAIL.value,
            recipient=recipient,
            full_name=full_name,
            reset_url=reset_url,
        )

    async def enqueue_email(
        self,
        *,
        template: EmailTemplate,
        recipient: str,
        context: dict[str, str],
    ) -> None:
        await self._pool.enqueue_job(
            TaskName.SEND_EMAIL.value,
            template=template.value,
            recipient=recipient,
            context=context,
        )

    async def enqueue_attachment_processing(self, attachment_id: uuid.UUID) -> None:
        await self._pool.enqueue_job(
            TaskName.PROCESS_ATTACHMENT.value,
            attachment_id=str(attachment_id),
            _job_id=attachment_job_id(attachment_id),
        )

    async def enqueue_invoice_rendering(self, invoice_id: uuid.UUID) -> None:
        await self._pool.enqueue_job(
            TaskName.RENDER_INVOICE.value,
            invoice_id=str(invoice_id),
            _job_id=invoice_job_id(invoice_id),
        )
