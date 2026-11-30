from decimal import Decimal

import pytest

from app.models.enums import EstimateItemType
from app.services.estimate_pricing import (
    LineAmounts,
    PricedLine,
    estimate_totals,
    line_amounts,
)


@pytest.mark.parametrize(
    ("quantity", "price", "vat_rate", "expected"),
    [
        ("1", "100.00", "23", LineAmounts(Decimal("100.00"), Decimal("23.00"), Decimal("123.00"))),
        ("4.5", "45.00", "23", LineAmounts(Decimal("202.50"), Decimal("46.58"), Decimal("249.08"))),
        ("1.5", "150.00", "8", LineAmounts(Decimal("225.00"), Decimal("18.00"), Decimal("243.00"))),
        ("3", "0.33", "23", LineAmounts(Decimal("0.99"), Decimal("0.23"), Decimal("1.22"))),
        ("2", "10.00", "0", LineAmounts(Decimal("20.00"), Decimal("0.00"), Decimal("20.00"))),
    ],
)
def test_line_amounts_round_each_line_to_grosze(
    quantity: str,
    price: str,
    vat_rate: str,
    expected: LineAmounts,
) -> None:
    assert line_amounts(Decimal(quantity), Decimal(price), Decimal(vat_rate)) == expected


def test_totals_split_labor_and_parts() -> None:
    lines = [
        PricedLine(EstimateItemType.PART, line_amounts(Decimal(1), Decimal("85.00"), Decimal(23))),
        PricedLine(EstimateItemType.PART, line_amounts(Decimal(1), Decimal("95.00"), Decimal(23))),
        PricedLine(
            EstimateItemType.LABOR, line_amounts(Decimal(2), Decimal("150.00"), Decimal(23))
        ),
    ]

    totals = estimate_totals(lines)

    assert totals.parts_net == Decimal("180.00")
    assert totals.labor_net == Decimal("300.00")
    assert totals.total_net == Decimal("480.00")
    assert totals.total_vat == Decimal("110.40")
    assert totals.total_gross == Decimal("590.40")


def test_empty_estimate_has_zero_totals() -> None:
    totals = estimate_totals([])

    assert totals.total_gross == Decimal(0)
    assert totals.labor_net == totals.parts_net == Decimal(0)
