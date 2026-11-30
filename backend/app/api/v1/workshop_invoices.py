import uuid
from typing import Annotated

from fastapi import APIRouter, Query, status

from app.api.dependencies import (
    CurrentUserDep,
    InvoiceServiceDep,
    ManagedWorkshopDep,
    PageParamsDep,
    StaffWorkshopDep,
)
from app.api.v1.invoice_mappers import to_invoice_list_item, to_staff_invoice_read
from app.models.enums import InvoiceStatus
from app.repositories.invoice_repository import InvoiceFilters
from app.schemas.errors import error_responses
from app.schemas.invoice import InvoiceListItem, InvoicePdfLink, PaymentRecord, StaffInvoiceRead
from app.schemas.pagination import Page

router = APIRouter(prefix="/workshops/{workshop_id}", tags=["invoices"])

STAFF_ERRORS = (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN, status.HTTP_404_NOT_FOUND)
CHANGE_ERRORS = error_responses(*STAFF_ERRORS, status.HTTP_409_CONFLICT)
SEARCH_MAX_LENGTH = 100


@router.get(
    "/invoices",
    summary="List invoices of a workshop",
    description="Newest first. Search matches the invoice number or the buyer name.",
    responses=error_responses(*STAFF_ERRORS),
)
async def list_invoices(
    workshop: StaffWorkshopDep,
    invoice_service: InvoiceServiceDep,
    page: PageParamsDep,
    invoice_status: Annotated[
        InvoiceStatus | None,
        Query(alias="status", description="Only issued or only paid invoices"),
    ] = None,
    search: Annotated[str | None, Query(max_length=SEARCH_MAX_LENGTH)] = None,
) -> Page[InvoiceListItem]:
    filters = InvoiceFilters(status=invoice_status, search=search.strip() if search else None)
    invoices, total = await invoice_service.list_for_staff(workshop, filters, page)
    return Page[InvoiceListItem](
        items=[to_invoice_list_item(invoice) for invoice in invoices],
        total=total,
        limit=page.limit,
        offset=page.offset,
    )


@router.get(
    "/invoices/{invoice_id}",
    summary="Get an invoice",
    responses=error_responses(*STAFF_ERRORS),
)
async def get_invoice(
    invoice_id: uuid.UUID,
    workshop: StaffWorkshopDep,
    invoice_service: InvoiceServiceDep,
) -> StaffInvoiceRead:
    invoice = await invoice_service.get_for_staff(workshop, invoice_id)
    return to_staff_invoice_read(invoice)


@router.get(
    "/invoices/{invoice_id}/pdf",
    summary="Get a link to the invoice PDF",
    description=(
        "Returns a short lived download link. When the document is still being generated "
        "the response is INVOICE_PDF_NOT_READY and generation is started again."
    ),
    responses=CHANGE_ERRORS,
)
async def get_invoice_pdf(
    invoice_id: uuid.UUID,
    workshop: StaffWorkshopDep,
    invoice_service: InvoiceServiceDep,
) -> InvoicePdfLink:
    invoice = await invoice_service.get_for_staff(workshop, invoice_id)
    return await invoice_service.pdf_link(invoice)


@router.post(
    "/invoices/{invoice_id}/payment",
    summary="Record a payment taken at the workshop",
    description="Marks the invoice as paid by cash, card or transfer and emails the client.",
    responses=CHANGE_ERRORS,
)
async def record_payment(
    invoice_id: uuid.UUID,
    payment: PaymentRecord,
    workshop: ManagedWorkshopDep,
    user: CurrentUserDep,
    invoice_service: InvoiceServiceDep,
) -> StaffInvoiceRead:
    invoice = await invoice_service.record_payment(workshop, user, invoice_id, payment)
    return to_staff_invoice_read(invoice)


@router.post(
    "/orders/{order_id}/invoice",
    status_code=status.HTTP_201_CREATED,
    summary="Issue the invoice of an order now",
    description=(
        "Invoices are issued automatically when the order is ready. Managers can issue it "
        "earlier once the repair has started."
    ),
    responses=CHANGE_ERRORS,
)
async def issue_invoice(
    order_id: uuid.UUID,
    workshop: ManagedWorkshopDep,
    user: CurrentUserDep,
    invoice_service: InvoiceServiceDep,
) -> StaffInvoiceRead:
    invoice = await invoice_service.issue_manually(workshop, user, order_id)
    return to_staff_invoice_read(invoice)
