from datetime import date
from decimal import Decimal

from app.models.invoice import Invoice

THOUSANDS_SEPARATOR = chr(0x00A0)
DECIMAL_SEPARATOR = ","
DATE_FORMAT = "%d.%m.%Y"


def format_money(amount: Decimal) -> str:
    formatted = f"{amount:,.2f}"
    return formatted.replace(",", THOUSANDS_SEPARATOR).replace(".", DECIMAL_SEPARATOR)


def format_quantity(quantity: Decimal) -> str:
    normalized = quantity.normalize()
    text = f"{normalized:f}" if normalized == normalized.to_integral() else f"{quantity:.2f}"
    return text.replace(".", DECIMAL_SEPARATOR)


def format_date(value: date) -> str:
    return value.strftime(DATE_FORMAT)


def invoice_email_context(invoice: Invoice, full_name: str) -> dict[str, str]:
    return {
        "full_name": full_name,
        "invoice_number": invoice.number,
        "workshop_name": invoice.seller_name,
        "workshop_phone": invoice.seller_phone,
        "total_gross": format_money(invoice.total_gross),
        "issue_date": format_date(invoice.issue_date),
        "due_date": format_date(invoice.due_date),
    }
