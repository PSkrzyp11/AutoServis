import uuid
from collections.abc import Sequence

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.email import EmailTemplate
from app.core.errors import ConflictError, ErrorCode, NotFoundError
from app.core.logging import get_logger
from app.core.storage import ObjectStorage
from app.core.time import utc_now
from app.models.enums import InvoiceStatus
from app.models.invoice import Invoice
from app.models.service_order import ServiceOrder
from app.models.user import User
from app.models.workshop import Workshop
from app.repositories.invoice_repository import InvoiceFilters, InvoiceRepository
from app.repositories.order_repository import OrderRepository
from app.schemas.invoice import InvoicePdfLink, PaymentRecord
from app.schemas.pagination import PageParams
from app.services.invoice_issuer import INVOICEABLE_STATUSES, InvoiceIssuer
from app.services.invoice_notifications import invoice_email_context
from app.services.order_service import order_not_found
from app.services.outbox import Outbox
from app.ws.events import RealtimeEvent, RealtimeEventType, user_channel, workshop_channel

logger = get_logger()


def invoice_not_found() -> NotFoundError:
    return NotFoundError("Invoice not found")


class InvoiceService:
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
        self._invoices = InvoiceRepository(session)
        self._orders = OrderRepository(session)
        self._issuer = InvoiceIssuer(session, settings.invoice_payment_days)

    async def list_for_staff(
        self,
        workshop: Workshop,
        filters: InvoiceFilters,
        page: PageParams,
    ) -> tuple[Sequence[Invoice], int]:
        return await self._invoices.search(workshop.id, filters, page)

    async def get_for_staff(self, workshop: Workshop, invoice_id: uuid.UUID) -> Invoice:
        invoice = await self._invoices.get_detailed(invoice_id)
        if invoice is None or invoice.workshop_id != workshop.id:
            raise invoice_not_found()
        return invoice

    async def get_for_client(self, client: User, order_id: uuid.UUID) -> Invoice:
        order = await self._orders.get_detailed_for_client(client.id, order_id)
        if order is None:
            raise order_not_found()
        invoice_id = await self._invoices.get_id_for_order(order.id)
        invoice = await self._invoices.get_detailed(invoice_id) if invoice_id else None
        if invoice is None:
            raise invoice_not_found()
        return invoice

    async def issue_manually(
        self,
        workshop: Workshop,
        actor: User,
        order_id: uuid.UUID,
    ) -> Invoice:
        locked = await self._orders.get_for_update(order_id)
        if locked is None or locked.workshop_id != workshop.id:
            raise order_not_found()
        if locked.status not in INVOICEABLE_STATUSES:
            raise ConflictError(
                ErrorCode.INVOICE_NOT_ALLOWED,
                "Invoices are issued once the repair has started",
            )
        order = await self._detailed_order(order_id)
        if await self._issuer.existing_for(order) is not None:
            raise ConflictError(
                ErrorCode.INVOICE_ALREADY_ISSUED,
                "The order already has an invoice",
            )
        invoice = await self._issuer.create(order, actor)
        self._outbox.add_invoice_rendering(invoice.id)
        self._stage_order_events(order)
        await self._session.commit()
        await self._outbox.flush()
        return await self._detailed(invoice.id)

    async def record_payment(
        self,
        workshop: Workshop,
        actor: User,
        invoice_id: uuid.UUID,
        payment: PaymentRecord,
    ) -> Invoice:
        invoice = await self._invoices.lock(workshop.id, invoice_id)
        if invoice is None:
            raise invoice_not_found()
        if invoice.status is InvoiceStatus.PAID:
            raise ConflictError(ErrorCode.INVOICE_ALREADY_PAID, "The invoice is already paid")
        invoice.status = InvoiceStatus.PAID
        invoice.payment_method = payment.method
        invoice.payment_note = payment.note
        invoice.paid_at = utc_now()
        invoice.payment_recorded_by_id = actor.id
        await self._session.flush()
        order = await self._detailed_order(invoice.order_id)
        self._outbox.add_email(
            EmailTemplate.INVOICE_PAID,
            invoice.buyer_email,
            invoice_email_context(invoice, order.appointment.client.full_name),
        )
        self._stage_order_events(order)
        await self._session.commit()
        await self._outbox.flush()
        logger.info("invoice_paid", invoice_id=str(invoice.id), method=payment.method.value)
        return await self._detailed(invoice.id)

    async def pdf_link(self, invoice: Invoice) -> InvoicePdfLink:
        if invoice.pdf_rendered_at is None:
            self._outbox.add_invoice_rendering(invoice.id)
            await self._outbox.flush()
            raise ConflictError(
                ErrorCode.INVOICE_PDF_NOT_READY,
                "The PDF document is being prepared, try again in a moment",
            )
        expires_in = self._settings.invoice_download_ttl_seconds
        url = await self._storage.presign_download(
            key=invoice.pdf_key,
            expires_in=expires_in,
            download_name=invoice.pdf_file_name,
        )
        return InvoicePdfLink(
            url=url,
            file_name=invoice.pdf_file_name,
            expires_in_seconds=expires_in,
        )

    async def _detailed_order(self, order_id: uuid.UUID) -> ServiceOrder:
        order = await self._orders.get_detailed(order_id)
        if order is None:
            raise order_not_found()
        return order

    async def _detailed(self, invoice_id: uuid.UUID) -> Invoice:
        invoice = await self._invoices.get_detailed(invoice_id)
        if invoice is None:
            raise invoice_not_found()
        return invoice

    def _stage_order_events(self, order: ServiceOrder) -> None:
        event = RealtimeEvent(
            type=RealtimeEventType.ORDER_CHANGED,
            entity_id=order.id,
            workshop_id=order.workshop_id,
        )
        self._outbox.add_event(workshop_channel(order.workshop_id), event)
        self._outbox.add_event(user_channel(order.appointment.client_id), event)
