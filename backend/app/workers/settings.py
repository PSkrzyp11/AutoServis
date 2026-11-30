from contextlib import AsyncExitStack
from datetime import timedelta

from arq.connections import RedisSettings
from arq.cron import cron
from arq.worker import func
from sqlalchemy.ext.asyncio import AsyncEngine

from app.core.config import get_settings
from app.core.database import create_engine, create_session_factory
from app.core.email import EmailRenderer, SmtpEmailSender
from app.core.logging import configure_logging, get_logger
from app.core.sentry import configure_sentry
from app.core.storage import open_s3_storage
from app.services.attachment_processing import AttachmentProcessor
from app.services.invoice_delivery import InvoiceDelivery
from app.services.invoice_document import InvoiceDocumentRenderer
from app.services.maintenance_reminders import MaintenanceReminders
from app.workers.queue import TaskName
from app.workers.tasks import (
    WorkerContext,
    process_attachment,
    remove_stale_uploads,
    render_invoice,
    send_due_appointment_reminders,
    send_email,
    send_invoice_reminders,
    send_maintenance_reminders,
    send_password_reset_email,
)
from app.ws.events import RedisEventPublisher

MAX_TASK_TRIES = 5
REMINDER_MINUTES = frozenset({0, 15, 30, 45})
STALE_UPLOAD_CLEANUP_MINUTE = 7
INVOICE_REMINDER_HOUR_UTC = 8
INVOICE_REMINDER_MINUTE = 0
MAINTENANCE_REMINDER_HOUR_UTC = 7
MAINTENANCE_REMINDER_MINUTE = 0

logger = get_logger()


async def startup(ctx: WorkerContext) -> None:
    settings = get_settings()
    configure_logging(settings)
    configure_sentry(settings)
    engine = create_engine(settings)
    session_factory = create_session_factory(engine)
    exit_stack = AsyncExitStack()
    storage = await open_s3_storage(settings, exit_stack)
    ctx["settings"] = settings
    ctx["engine"] = engine
    ctx["session_factory"] = session_factory
    ctx["exit_stack"] = exit_stack
    ctx["attachment_processor"] = AttachmentProcessor(
        session_factory,
        storage,
        RedisEventPublisher(ctx["redis"]),
        settings.attachment_pending_ttl,
    )
    email_renderer = EmailRenderer()
    email_sender = SmtpEmailSender(settings)
    ctx["email_renderer"] = email_renderer
    ctx["email_sender"] = email_sender
    ctx["invoice_delivery"] = InvoiceDelivery(
        session_factory=session_factory,
        storage=storage,
        documents=InvoiceDocumentRenderer(),
        email_renderer=email_renderer,
        email_sender=email_sender,
        reminder_after=timedelta(days=settings.invoice_reminder_days),
    )
    ctx["maintenance_reminders"] = MaintenanceReminders(
        session_factory=session_factory,
        email_renderer=email_renderer,
        email_sender=email_sender,
        publisher=RedisEventPublisher(ctx["redis"]),
    )
    logger.info("worker_started", environment=settings.app_env.value)


async def shutdown(ctx: WorkerContext) -> None:
    exit_stack: AsyncExitStack = ctx["exit_stack"]
    await exit_stack.aclose()
    engine: AsyncEngine = ctx["engine"]
    await engine.dispose()
    logger.info("worker_stopped")


class WorkerSettings:
    functions = (
        func(send_password_reset_email, name=TaskName.SEND_PASSWORD_RESET_EMAIL.value),
        func(send_email, name=TaskName.SEND_EMAIL.value),
        func(process_attachment, name=TaskName.PROCESS_ATTACHMENT.value),
        func(render_invoice, name=TaskName.RENDER_INVOICE.value),
    )
    cron_jobs = (
        cron(send_due_appointment_reminders, minute=set(REMINDER_MINUTES)),
        cron(remove_stale_uploads, minute=STALE_UPLOAD_CLEANUP_MINUTE),
        cron(
            send_invoice_reminders,
            hour=INVOICE_REMINDER_HOUR_UTC,
            minute=INVOICE_REMINDER_MINUTE,
        ),
        cron(
            send_maintenance_reminders,
            hour=MAINTENANCE_REMINDER_HOUR_UTC,
            minute=MAINTENANCE_REMINDER_MINUTE,
        ),
    )
    on_startup = startup
    on_shutdown = shutdown
    redis_settings = RedisSettings.from_dsn(get_settings().redis_url)
    max_tries = MAX_TASK_TRIES
