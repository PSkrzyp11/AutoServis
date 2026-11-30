from collections.abc import Iterable
from dataclasses import dataclass
from decimal import Decimal

from app.core.money import PERCENT_DIVISOR, round_money
from app.models.enums import EstimateItemType

ZERO = Decimal(0)


@dataclass(frozen=True)
class LineAmounts:
    net: Decimal
    vat: Decimal
    gross: Decimal


@dataclass(frozen=True)
class PricedLine:
    type: EstimateItemType
    amounts: LineAmounts


@dataclass(frozen=True)
class EstimateTotals:
    labor_net: Decimal
    parts_net: Decimal
    total_net: Decimal
    total_vat: Decimal
    total_gross: Decimal


def line_amounts(quantity: Decimal, unit_price_net: Decimal, vat_rate: Decimal) -> LineAmounts:
    net = round_money(quantity * unit_price_net)
    vat = round_money(net * vat_rate / PERCENT_DIVISOR)
    return LineAmounts(net=net, vat=vat, gross=net + vat)


def estimate_totals(lines: Iterable[PricedLine]) -> EstimateTotals:
    labor_net = parts_net = total_vat = ZERO
    for line in lines:
        if line.type is EstimateItemType.LABOR:
            labor_net += line.amounts.net
        else:
            parts_net += line.amounts.net
        total_vat += line.amounts.vat
    total_net = labor_net + parts_net
    return EstimateTotals(
        labor_net=labor_net,
        parts_net=parts_net,
        total_net=total_net,
        total_vat=total_vat,
        total_gross=total_net + total_vat,
    )
