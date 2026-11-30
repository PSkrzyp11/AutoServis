from datetime import time
from decimal import Decimal
from pathlib import Path
from typing import Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import STAFF_ROLES, MaintenanceKind, OrderStatus, PaymentMethod, UserRole
from app.schemas.bay import BayCreate
from app.schemas.common import FullName, NormalizedEmail, PhoneNumber
from app.schemas.estimate import LaborName
from app.schemas.inventory import NonNegativeQuantity, PartCreate, PositiveQuantity, Sku
from app.schemas.invoice import BillingProfileUpdate
from app.schemas.order import DiagnosisText
from app.schemas.service_book import EntryDescription, EntryWorkshopName
from app.schemas.service_type import ServiceTypeCreate
from app.schemas.vehicle import MileageKm, PlateNumber, VehicleCreate
from app.schemas.workshop import ClosureCreate, OpeningHoursEntry, WorkshopCreate
from app.services.order_workflow import path_to

DEMO_DATA_FILE = Path(__file__).resolve().parent / "data" / "pl" / "demo.json"
MAX_PRICE_ADJUSTMENT_PERCENT = 50
MAX_ORDER_AGE_DAYS = 30
MAX_SERVICE_ENTRY_AGE_DAYS = 3650
INVOICED_STATUSES = frozenset({OrderStatus.READY, OrderStatus.COMPLETED})


class SeedPerson(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: NormalizedEmail
    full_name: FullName
    phone: PhoneNumber


class SeedStaffMember(SeedPerson):
    role: UserRole

    @field_validator("role")
    @classmethod
    def validate_staff_role(cls, role: UserRole) -> UserRole:
        if role not in STAFF_ROLES:
            message = "Workshop staff must be a mechanic or a manager"
            raise ValueError(message)
        return role


class SeedServiceEntry(BaseModel):
    model_config = ConfigDict(extra="forbid")

    plate_number: PlateNumber
    days_ago: int = Field(ge=1, le=MAX_SERVICE_ENTRY_AGE_DAYS)
    mileage_km: MileageKm | None = None
    maintenance_kind: MaintenanceKind | None = None
    description: EntryDescription
    workshop_name: EntryWorkshopName | None = None


class SeedClient(SeedPerson):
    vehicles: list[VehicleCreate]
    billing: BillingProfileUpdate | None = None
    service_entries: list[SeedServiceEntry] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_service_entries(self) -> Self:
        plates = {vehicle.plate_number for vehicle in self.vehicles}
        unknown = [
            entry.plate_number for entry in self.service_entries if entry.plate_number not in plates
        ]
        if unknown:
            message = f"Service entries reference unknown vehicles: {', '.join(unknown)}"
            raise ValueError(message)
        return self


class SeedPart(PartCreate):
    initial_quantity: NonNegativeQuantity = Field(default=Decimal(0), exclude=True)


class SeedEstimateItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    part: Sku | None = None
    labor: LaborName | None = None
    quantity: PositiveQuantity

    @model_validator(mode="after")
    def validate_kind(self) -> Self:
        if (self.part is None) == (self.labor is None):
            message = "An estimate item is either a part or labor"
            raise ValueError(message)
        return self


class SeedWorkshop(WorkshopCreate):
    price_adjustment_percent: int = Field(
        ge=-MAX_PRICE_ADJUSTMENT_PERCENT,
        le=MAX_PRICE_ADJUSTMENT_PERCENT,
    )
    opening_hours: list[OpeningHoursEntry]
    closures: list[ClosureCreate]
    bays: list[BayCreate]
    staff: list[SeedStaffMember]
    stock: dict[str, NonNegativeQuantity] = Field(description="Quantity on hand per SKU")


class SeedOrder(BaseModel):
    model_config = ConfigDict(extra="forbid")

    workshop: str
    client_email: NormalizedEmail
    plate_number: PlateNumber
    service: str
    bay: str
    mechanic_email: NormalizedEmail | None
    days_ago: int = Field(ge=1, le=MAX_ORDER_AGE_DAYS)
    start_time: time
    status: OrderStatus
    diagnosis: DiagnosisText | None = None
    estimate: list[SeedEstimateItem] = Field(default_factory=list)
    paid_with: PaymentMethod | None = None

    @model_validator(mode="after")
    def validate_payment(self) -> Self:
        if self.paid_with is not None and self.status not in INVOICED_STATUSES:
            message = f"Only ready or completed orders can be paid, not {self.status.value}"
            raise ValueError(message)
        return self

    @model_validator(mode="after")
    def validate_estimate(self) -> Self:
        approved_path = OrderStatus.WAITING_FOR_APPROVAL in path_to(self.status)
        if approved_path and (self.diagnosis is None or not self.estimate):
            message = f"Orders in status {self.status.value} need a diagnosis and an estimate"
            raise ValueError(message)
        return self


class SeedData(BaseModel):
    model_config = ConfigDict(extra="forbid")

    service_catalog: list[ServiceTypeCreate]
    parts_catalog: list[SeedPart]
    workshops: list[SeedWorkshop]
    clients: list[SeedClient]
    orders: list[SeedOrder]


def load_seed_data(path: Path = DEMO_DATA_FILE) -> SeedData:
    return SeedData.model_validate_json(path.read_text(encoding="utf-8"))
