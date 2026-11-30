from typing import Any

from app.models.invoice import Invoice
from app.schemas.invoice import (
    InvoiceItemRead,
    InvoiceListItem,
    InvoiceParty,
    InvoiceRead,
    StaffInvoiceRead,
    VatSummaryRead,
)
from app.schemas.invoice_summary import InvoiceSummary
from app.schemas.order import OrderPerson
from app.services.invoice_pricing import vat_summary


def to_invoice_summary(invoice: Invoice) -> InvoiceSummary:
    return InvoiceSummary.model_validate(invoice)


def to_invoice_list_item(invoice: Invoice) -> InvoiceListItem:
    return InvoiceListItem(
        **InvoiceSummary.model_validate(invoice).model_dump(),
        order_id=invoice.order_id,
        buyer_name=invoice.buyer_name,
        payment_method=invoice.payment_method,
    )


def invoice_fields(invoice: Invoice) -> dict[str, Any]:
    return {
        **InvoiceSummary.model_validate(invoice).model_dump(),
        "sale_date": invoice.sale_date,
        "seller": InvoiceParty(
            name=invoice.seller_name,
            tax_id=invoice.seller_tax_id,
            street=invoice.seller_street,
            postal_code=invoice.seller_postal_code,
            city=invoice.seller_city,
        ),
        "seller_phone": invoice.seller_phone,
        "seller_email": invoice.seller_email,
        "buyer": InvoiceParty(
            name=invoice.buyer_name,
            tax_id=invoice.buyer_tax_id,
            street=invoice.buyer_street,
            postal_code=invoice.buyer_postal_code,
            city=invoice.buyer_city,
        ),
        "buyer_email": invoice.buyer_email,
        "items": [InvoiceItemRead.model_validate(item) for item in invoice.items],
        "vat_summary": [
            VatSummaryRead(
                vat_rate=row.vat_rate,
                net_amount=row.net_amount,
                vat_amount=row.vat_amount,
                gross_amount=row.gross_amount,
            )
            for row in vat_summary(invoice.items)
        ],
        "total_net": invoice.total_net,
        "total_vat": invoice.total_vat,
        "payment_method": invoice.payment_method,
        "pdf_ready": invoice.pdf_rendered_at is not None,
    }


def to_invoice_read(invoice: Invoice) -> InvoiceRead:
    return InvoiceRead(**invoice_fields(invoice))


def to_staff_invoice_read(invoice: Invoice) -> StaffInvoiceRead:
    return StaffInvoiceRead(
        **invoice_fields(invoice),
        order_id=invoice.order_id,
        issued_by=OrderPerson.model_validate(invoice.issued_by) if invoice.issued_by else None,
        payment_recorded_by=(
            OrderPerson.model_validate(invoice.payment_recorded_by)
            if invoice.payment_recorded_by
            else None
        ),
        payment_note=invoice.payment_note,
        reminder_sent_at=invoice.reminder_sent_at,
    )
