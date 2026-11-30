import asyncio
import uuid
from datetime import timedelta
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.email import EmailAttachment, EmailRenderer, EmailSender, EmailTemplate
from app.core.logging import get_logger
from app.core.storage import ObjectStorage
from app.core.time import utc_now
from app.models.invoice import Invoice
from app.repositories.invoice_repository import InvoiceRepository
from app.services.invoice_document import PDF_CONTENT_TYPE, InvoiceDocumentRenderer, render_pdf
from app.services.invoice_notifications import invoice_email_context

REMINDER_TIME_ZONE = ZoneInfo("Europe/Warsaw")

logger = get_logger()


class InvoiceDelivery:
    def __init__(
        self,
        *,
        session_factory: async_sessionmaker[AsyncSession],
        storage: ObjectStorage,
        documents: InvoiceDocumentRenderer,
        email_renderer: EmailRenderer,
        email_sender: EmailSender,
        reminder_after: timedelta,
    ) -> None:
        self._session_factory = session_factory
        self._storage = storage
        self._documents = documents
        self._email_renderer = email_renderer
        self._email_sender = email_sender
        self._reminder_after = reminder_after

    async def render(self, invoice_id: uuid.UUID) -> bool:
        async with self._session_factory() as session:
            invoices = InvoiceRepository(session)
            invoice = await invoices.get_detailed(invoice_id)
            if invoice is None:
                return False
            html = self._documents.render_html(invoice)
            document = await asyncio.to_thread(render_pdf, html)
            await self._storage.write(
                key=invoice.pdf_key,
                data=document,
                content_type=PDF_CONTENT_TYPE,
            )
            invoice.pdf_rendered_at = utc_now()
            await session.commit()
            if invoice.issued_email_sent_at is None:
                await self._send_issued(invoice, document)
                invoice.issued_email_sent_at = utc_now()
                await session.commit()
        logger.info("invoice_rendered", invoice_id=str(invoice_id))
        return True

    async def send_reminders(self) -> int:
        today = utc_now().astimezone(REMINDER_TIME_ZONE).date()
        async with self._session_factory() as session:
            invoices = InvoiceRepository(session)
            claimed = await invoices.claim_reminders(today - self._reminder_after, utc_now())
            await session.commit()
            for invoice_id in claimed:
                invoice = await invoices.get_detailed(invoice_id)
                if invoice is not None:
                    await self._send(EmailTemplate.INVOICE_REMINDER, invoice)
        logger.info("invoice_reminders_sent", count=len(claimed))
        return len(claimed)

    async def _send_issued(self, invoice: Invoice, document: bytes) -> None:
        attachment = EmailAttachment(
            file_name=invoice.pdf_file_name,
            content_type=PDF_CONTENT_TYPE,
            data=document,
        )
        await self._send(EmailTemplate.INVOICE_ISSUED, invoice, (attachment,))

    async def _send(
        self,
        template: EmailTemplate,
        invoice: Invoice,
        attachments: tuple[EmailAttachment, ...] = (),
    ) -> None:
        email = self._email_renderer.render(
            template,
            invoice_email_context(invoice, invoice.buyer_name),
        )
        await self._email_sender.send(
            recipient=invoice.buyer_email,
            email=email,
            attachments=attachments,
        )
