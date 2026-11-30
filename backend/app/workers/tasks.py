import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.email import EmailRenderer, EmailSender, EmailTemplate
from app.core.logging import get_logger
from app.services.appointment_service import AppointmentReminderService
from app.services.attachment_processing import AttachmentProcessor
from app.services.invoice_delivery import InvoiceDelivery
from app.services.maintenance_reminders import MaintenanceReminders

logger = get_logger()

WorkerContext = dict[str, Any]


async def send_password_reset_email(
    ctx: WorkerContext,
    *,
    recipient: str,
    full_name: str,
    reset_url: str,
) -> None:
    settings: Settings = ctx["settings"]
    renderer: EmailRenderer = ctx["email_renderer"]
    sender: EmailSender = ctx["email_sender"]

    email = renderer.render(
        EmailTemplate.PASSWORD_RESET,
        {
            "full_name": full_name,
            "reset_url": reset_url,
            "expires_in_minutes": settings.password_reset_token_ttl_minutes,
        },
    )
    await sender.send(recipient=recipient, email=email)
    logger.info("password_reset_email_sent")


async def send_email(
    ctx: WorkerContext,
    *,
    template: str,
    recipient: str,
    context: dict[str, str],
) -> None:
    renderer: EmailRenderer = ctx["email_renderer"]
    sender: EmailSender = ctx["email_sender"]
    email_template = EmailTemplate(template)
    await sender.send(recipient=recipient, email=renderer.render(email_template, context))
    logger.info("email_sent", template=email_template.value)


async def send_due_appointment_reminders(ctx: WorkerContext) -> int:
    settings: Settings = ctx["settings"]
    session_factory: async_sessionmaker[AsyncSession] = ctx["session_factory"]
    renderer: EmailRenderer = ctx["email_renderer"]
    sender: EmailSender = ctx["email_sender"]

    async with session_factory() as session:
        reminders = await AppointmentReminderService(session, settings).claim_due_reminders()

    for reminder in reminders:
        recipient = reminder.pop("recipient")
        email = renderer.render(EmailTemplate.APPOINTMENT_REMINDER, reminder)
        await sender.send(recipient=recipient, email=email)
    logger.info("appointment_reminders_sent", count=len(reminders))
    return len(reminders)


async def process_attachment(ctx: WorkerContext, *, attachment_id: str) -> str | None:
    processor: AttachmentProcessor = ctx["attachment_processor"]
    status = await processor.process(uuid.UUID(attachment_id))
    return status.value if status else None


async def remove_stale_uploads(ctx: WorkerContext) -> int:
    processor: AttachmentProcessor = ctx["attachment_processor"]
    return await processor.remove_stale_uploads()


async def render_invoice(ctx: WorkerContext, *, invoice_id: str) -> bool:
    delivery: InvoiceDelivery = ctx["invoice_delivery"]
    return await delivery.render(uuid.UUID(invoice_id))


async def send_invoice_reminders(ctx: WorkerContext) -> int:
    delivery: InvoiceDelivery = ctx["invoice_delivery"]
    return await delivery.send_reminders()


async def send_maintenance_reminders(ctx: WorkerContext) -> int:
    reminders: MaintenanceReminders = ctx["maintenance_reminders"]
    return await reminders.send_due()
