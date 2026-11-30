from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from decimal import Decimal

from app.models.invoice import InvoiceItem

ZERO = Decimal(0)


@dataclass(frozen=True)
class VatSummary:
    vat_rate: Decimal
    net_amount: Decimal
    vat_amount: Decimal
    gross_amount: Decimal


@dataclass(frozen=True)
class InvoiceTotals:
    net: Decimal
    vat: Decimal
    gross: Decimal


def vat_summary(items: Iterable[InvoiceItem]) -> list[VatSummary]:
    net_by_rate: dict[Decimal, Decimal] = defaultdict(lambda: ZERO)
    vat_by_rate: dict[Decimal, Decimal] = defaultdict(lambda: ZERO)
    for item in items:
        rate = item.vat_rate.normalize()
        net_by_rate[rate] += item.net_amount
        vat_by_rate[rate] += item.vat_amount
    return [
        VatSummary(
            vat_rate=rate,
            net_amount=net_by_rate[rate],
            vat_amount=vat_by_rate[rate],
            gross_amount=net_by_rate[rate] + vat_by_rate[rate],
        )
        for rate in sorted(net_by_rate, reverse=True)
    ]


def invoice_totals(items: Iterable[InvoiceItem]) -> InvoiceTotals:
    net = vat = ZERO
    for item in items:
        net += item.net_amount
        vat += item.vat_amount
    return InvoiceTotals(net=net, vat=vat, gross=net + vat)
