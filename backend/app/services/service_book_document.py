from datetime import date
from pathlib import Path

from jinja2 import Environment, FileSystemLoader, StrictUndefined, select_autoescape

from app.models.user import User
from app.schemas.service_book import ServiceBookRead
from app.services.invoice_notifications import format_date, format_money, format_quantity

TEMPLATES_DIR = Path(__file__).resolve().parent.parent / "templates"
DEFAULT_LOCALE = "pl"
SERVICE_BOOK_TEMPLATE = "service_book.html"
THOUSANDS_SEPARATOR = chr(0x00A0)


def format_kilometres(value: int) -> str:
    return f"{value:,}".replace(",", THOUSANDS_SEPARATOR)


class ServiceBookDocumentRenderer:
    def __init__(self, locale: str = DEFAULT_LOCALE, templates_dir: Path = TEMPLATES_DIR) -> None:
        self._environment = Environment(
            loader=FileSystemLoader(templates_dir / locale / "service_book"),
            autoescape=select_autoescape(enabled_extensions=("html",)),
            undefined=StrictUndefined,
        )
        self._environment.filters["money"] = format_money
        self._environment.filters["quantity"] = format_quantity
        self._environment.filters["date"] = format_date
        self._environment.filters["km"] = format_kilometres

    def render_html(self, book: ServiceBookRead, owner: User, generated_on: date) -> str:
        return self._environment.get_template(SERVICE_BOOK_TEMPLATE).render(
            book=book,
            owner_name=owner.full_name,
            generated_on=generated_on,
        )
