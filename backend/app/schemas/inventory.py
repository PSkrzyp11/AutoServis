import uuid
from datetime import datetime
from decimal import Decimal
from enum import StrEnum
from typing import Annotated, Self

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    PlainSerializer,
    StringConstraints,
    computed_field,
    model_validator,
)

from app.core.money import gross_from_net
from app.models.enums import PART_UNITS, QuantityUnit, StockMovementReason
from app.models.inventory import MOVEMENT_NOTE_MAX_LENGTH, PART_NAME_MAX_LENGTH, PART_SKU_MAX_LENGTH
from app.schemas.common import DecimalAmount, VatRate
from app.schemas.order import OrderPerson
from app.schemas.service_type import DEFAULT_VAT_RATE, NetPrice

QUANTITY_SCALE = Decimal("0.01")
MAX_QUANTITY_DIGITS = 10
QUANTITY_DECIMAL_PLACES = 2
SKU_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9._/-]*$"

PartName = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=2, max_length=PART_NAME_MAX_LENGTH),
]
Sku = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        to_upper=True,
        min_length=1,
        max_length=PART_SKU_MAX_LENGTH,
        pattern=SKU_PATTERN,
    ),
]
MovementNote = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=MOVEMENT_NOTE_MAX_LENGTH),
]


def validate_part_unit(unit: QuantityUnit) -> QuantityUnit:
    if unit not in PART_UNITS:
        message = "Parts are counted in pieces, sets or liters"
        raise ValueError(message)
    return unit


def serialize_quantity(value: Decimal) -> str:
    return str(value.quantize(QUANTITY_SCALE))


PartUnit = Annotated[QuantityUnit, AfterValidator(validate_part_unit)]
Quantity = Annotated[
    Decimal,
    Field(max_digits=MAX_QUANTITY_DIGITS, decimal_places=QUANTITY_DECIMAL_PLACES),
]
NonNegativeQuantity = Annotated[Quantity, Field(ge=0)]
PositiveQuantity = Annotated[Quantity, Field(gt=0)]
DecimalQuantity = Annotated[
    Decimal,
    PlainSerializer(serialize_quantity, return_type=str, when_used="json"),
]


class ManualMovementReason(StrEnum):
    DELIVERY = StockMovementReason.DELIVERY.value
    CORRECTION = StockMovementReason.CORRECTION.value


class PartSortField(StrEnum):
    NAME = "name"
    SKU = "sku"
    QUANTITY = "quantity"


class PartCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    sku: Sku = Field(description="Workshop specific stock keeping unit, stored in upper case")
    name: PartName
    unit: PartUnit = QuantityUnit.PIECE
    unit_price_net: NetPrice
    vat_rate: VatRate = Field(default=DEFAULT_VAT_RATE, description="VAT rate in percent")
    min_quantity: NonNegativeQuantity = Field(
        default=Decimal(0),
        description="Managers are notified when stock falls below this level",
    )
    initial_quantity: NonNegativeQuantity = Field(
        default=Decimal(0),
        description="Stock on hand, recorded as the first delivery",
    )


class PartUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    sku: Sku | None = None
    name: PartName | None = None
    unit: PartUnit | None = None
    unit_price_net: NetPrice | None = None
    vat_rate: VatRate | None = None
    min_quantity: NonNegativeQuantity | None = None
    is_active: bool | None = None


class PartRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    sku: str
    name: str
    unit: QuantityUnit
    unit_price_net: DecimalAmount
    vat_rate: DecimalAmount
    quantity: DecimalQuantity = Field(description="Stock on hand, negative when parts are missing")
    min_quantity: DecimalQuantity
    is_active: bool

    @computed_field(description="Unit price including VAT in PLN")
    def unit_price_gross(self) -> DecimalAmount:
        return gross_from_net(self.unit_price_net, self.vat_rate)

    @computed_field(description="Whether the stock is below the minimum level")
    def is_below_minimum(self) -> bool:
        return self.quantity < self.min_quantity


class StockMovementCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: ManualMovementReason
    delta: Quantity = Field(
        description="Change of stock, positive for deliveries, either sign for corrections",
    )
    note: MovementNote | None = Field(default=None, description="Required for corrections")

    @model_validator(mode="after")
    def validate_delta(self) -> Self:
        if self.delta == 0:
            message = "Stock change cannot be zero"
            raise ValueError(message)
        if self.reason is ManualMovementReason.DELIVERY and self.delta < 0:
            message = "Deliveries must increase the stock"
            raise ValueError(message)
        if self.reason is ManualMovementReason.CORRECTION and self.note is None:
            message = "Corrections need a note"
            raise ValueError(message)
        return self


class StockMovementRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    reason: StockMovementReason
    delta: DecimalQuantity
    quantity_after: DecimalQuantity
    note: str | None
    order_id: uuid.UUID | None
    estimate_id: uuid.UUID | None
    created_by: OrderPerson | None
    created_at: datetime
