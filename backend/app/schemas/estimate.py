import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.models.enums import EstimateDecision, EstimateItemType, EstimateStatus, QuantityUnit
from app.models.estimate import DECISION_NOTE_MAX_LENGTH, ITEM_NAME_MAX_LENGTH
from app.schemas.common import DecimalAmount, VatRate
from app.schemas.inventory import DecimalQuantity, PositiveQuantity
from app.schemas.order import OrderPerson
from app.schemas.service_type import NetPrice

MAX_ESTIMATE_ITEMS = 50

LaborName = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=2, max_length=ITEM_NAME_MAX_LENGTH),
]
DecisionNote = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=DECISION_NOTE_MAX_LENGTH),
]


class EstimatePartItemInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal[EstimateItemType.PART]
    part_id: uuid.UUID = Field(description="Active part from the workshop inventory")
    quantity: PositiveQuantity
    unit_price_net: NetPrice | None = Field(
        default=None,
        description="Overrides the inventory price when given",
    )


class EstimateLaborItemInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal[EstimateItemType.LABOR]
    name: LaborName
    quantity: PositiveQuantity = Field(description="Hours of work")
    unit_price_net: NetPrice | None = Field(
        default=None,
        description="Hourly rate net of VAT, the workshop labor rate when empty",
    )
    vat_rate: VatRate | None = Field(default=None, description="23 percent when empty")


EstimateItemInput = Annotated[
    EstimatePartItemInput | EstimateLaborItemInput,
    Field(discriminator="type"),
]


class EstimateItemsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[EstimateItemInput] = Field(max_length=MAX_ESTIMATE_ITEMS)


class EstimateRejection(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: DecisionNote | None = Field(default=None, description="Shown to the workshop")


class EstimateDecisionOnBehalf(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: EstimateDecision
    note: DecisionNote = Field(description="How the client gave the decision, kept in history")


class EstimateItemRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    position: int
    type: EstimateItemType
    part_id: uuid.UUID | None
    name: str
    quantity: DecimalQuantity
    unit: QuantityUnit
    unit_price_net: DecimalAmount
    vat_rate: DecimalAmount
    net_amount: DecimalAmount
    vat_amount: DecimalAmount
    gross_amount: DecimalAmount


class StaffEstimateItemRead(EstimateItemRead):
    stock_quantity: DecimalQuantity | None = Field(
        description="Current stock of the part, empty for labor",
    )


class EstimateTotalsRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    labor_net: DecimalAmount
    parts_net: DecimalAmount
    total_net: DecimalAmount
    total_vat: DecimalAmount
    total_gross: DecimalAmount


class EstimateSummary(EstimateTotalsRead):
    id: uuid.UUID
    version: int
    status: EstimateStatus
    created_at: datetime
    sent_at: datetime | None
    decided_at: datetime | None
    decided_on_behalf: bool
    decision_note: str | None


class EstimateRead(EstimateSummary):
    items: list[EstimateItemRead]


class StaffEstimateRead(EstimateSummary):
    items: list[StaffEstimateItemRead]
    created_by: OrderPerson | None
    decided_by: OrderPerson | None
