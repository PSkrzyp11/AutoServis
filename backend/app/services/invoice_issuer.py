import uuid
from datetime import date, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import get_logger
from app.core.time import utc_now
from app.models.enums import InvoiceStatus, InvoiceUnit, OrderStatus
from app.models.estimate import Estimate
from app.models.invoice import BillingProfile, Invoice, InvoiceItem
from app.models.service_order import ServiceOrder
from app.models.user import User
from app.repositories.estimate_repository import EstimateRepository
from app.repositories.invoice_repository import InvoiceRepository
from app.services.estimate_pricing import line_amounts
from app.services.invoice_pricing import invoice_totals

SERVICE_QUANTITY = Decimal(1)
INVOICE_NUMBER_PREFIX = "FV"
INVOICE_NUMBER_DIGITS = 4
INVOICEABLE_STATUSES = frozenset(
    {
        OrderStatus.WAITING_FOR_PARTS,
        OrderStatus.IN_PROGRESS,
        OrderStatus.READY,
        OrderStatus.COMPLETED,
    }
)

logger = get_logger()


def format_invoice_number(issue_date: date, sequence: int) -> str:
    return (
        f"{INVOICE_NUMBER_PREFIX}/{issue_date.year}/{issue_date.month:02d}/"
        f"{sequence:0{INVOICE_NUMBER_DIGITS}d}"
    )


def local_today(timezone: str) -> date:
    return utc_now().astimezone(ZoneInfo(timezone)).date()


def build_item(
    *,
    position: int,
    name: str,
    quantity: Decimal,
    unit: InvoiceUnit,
    unit_price_net: Decimal,
    vat_rate: Decimal,
) -> InvoiceItem:
    amounts = line_amounts(quantity, unit_price_net, vat_rate)
    return InvoiceItem(
        id=uuid.uuid4(),
        position=position,
        name=name,
        quantity=quantity,
        unit=unit,
        unit_price_net=unit_price_net,
        vat_rate=vat_rate,
        net_amount=amounts.net,
        vat_amount=amounts.vat,
        gross_amount=amounts.gross,
    )


def build_items(order: ServiceOrder, estimate: Estimate | None) -> list[InvoiceItem]:
    service_type = order.appointment.service_type
    items = [
        build_item(
            position=1,
            name=service_type.name,
            quantity=SERVICE_QUANTITY,
            unit=InvoiceUnit.SERVICE,
            unit_price_net=service_type.base_price_net,
            vat_rate=service_type.vat_rate,
        )
    ]
    estimate_items = sorted(estimate.items, key=lambda item: item.position) if estimate else []
    for offset, estimate_item in enumerate(estimate_items, start=2):
        items.append(
            build_item(
                position=offset,
                name=estimate_item.name,
                quantity=estimate_item.quantity,
                unit=InvoiceUnit(estimate_item.unit.value),
                unit_price_net=estimate_item.unit_price_net,
                vat_rate=estimate_item.vat_rate,
            )
        )
    return items


class InvoiceIssuer:
    def __init__(self, session: AsyncSession, payment_days: int) -> None:
        self._session = session
        self._payment_days = payment_days
        self._invoices = InvoiceRepository(session)
        self._estimates = EstimateRepository(session)

    async def existing_for(self, order: ServiceOrder) -> uuid.UUID | None:
        return await self._invoices.get_id_for_order(order.id)

    async def create(
        self,
        order: ServiceOrder,
        actor: User | None,
        issued_on: date | None = None,
    ) -> Invoice:
        workshop = order.appointment.workshop
        client = order.appointment.client
        issue_date = issued_on or local_today(workshop.timezone)
        sequence = await self._invoices.next_number(
            workshop.id,
            issue_date.year,
            issue_date.month,
        )
        profile = await self._invoices.get_billing_profile(client.id)
        items = build_items(order, await self._estimates.latest_accepted(order.id))
        totals = invoice_totals(items)
        invoice = Invoice(
            id=uuid.uuid4(),
            workshop_id=workshop.id,
            order_id=order.id,
            number=format_invoice_number(issue_date, sequence),
            status=InvoiceStatus.ISSUED,
            issue_date=issue_date,
            sale_date=issue_date,
            due_date=issue_date + timedelta(days=self._payment_days),
            seller_name=workshop.name,
            seller_tax_id=workshop.tax_id,
            seller_street=workshop.street,
            seller_postal_code=workshop.postal_code,
            seller_city=workshop.city,
            seller_phone=workshop.phone,
            seller_email=workshop.email,
            **self._buyer_fields(client, profile),
            total_net=totals.net,
            total_vat=totals.vat,
            total_gross=totals.gross,
            issued_by_id=actor.id if actor else None,
            items=items,
        )
        self._invoices.add(invoice)
        await self._session.flush()
        logger.info("invoice_issued", invoice_id=str(invoice.id), number=invoice.number)
        return invoice

    @staticmethod
    def _buyer_fields(client: User, profile: BillingProfile | None) -> dict[str, str | None]:
        return {
            "buyer_name": profile.company_name
            if profile and profile.company_name
            else client.full_name,
            "buyer_tax_id": profile.tax_id if profile else None,
            "buyer_street": profile.street if profile else None,
            "buyer_postal_code": profile.postal_code if profile else None,
            "buyer_city": profile.city if profile else None,
            "buyer_email": client.email,
        }
