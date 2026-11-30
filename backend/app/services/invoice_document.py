from pathlib import Path

from jinja2 import Environment, FileSystemLoader, StrictUndefined, select_autoescape
from weasyprint import HTML

from app.models.invoice import Invoice
from app.services.invoice_notifications import format_date, format_money, format_quantity
from app.services.invoice_pricing import vat_summary

TEMPLATES_DIR = Path(__file__).resolve().parent.parent / "templates"
DEFAULT_LOCALE = "pl"
INVOICE_TEMPLATE = "invoice.html"
PDF_CONTENT_TYPE = "application/pdf"


class InvoiceDocumentRenderer:
    def __init__(self, locale: str = DEFAULT_LOCALE, templates_dir: Path = TEMPLATES_DIR) -> None:
        self._environment = Environment(
            loader=FileSystemLoader(templates_dir / locale / "invoice"),
            autoescape=select_autoescape(enabled_extensions=("html",)),
            undefined=StrictUndefined,
        )
        self._environment.filters["money"] = format_money
        self._environment.filters["quantity"] = format_quantity
        self._environment.filters["date"] = format_date

    def render_html(self, invoice: Invoice) -> str:
        return self._environment.get_template(INVOICE_TEMPLATE).render(
            invoice=invoice,
            items=invoice.items,
            vat_summary=vat_summary(invoice.items),
        )


def render_pdf(html: str) -> bytes:
    document: bytes | None = HTML(string=html).write_pdf()
    if document is None:
        message = "WeasyPrint did not return a PDF document"
        raise RuntimeError(message)
    return document
