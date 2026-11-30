import uuid
from datetime import date, datetime
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.models.enums import InvoiceStatus, InvoiceUnit, MaintenanceKind, MaintenanceState
from app.models.service_book import ENTRY_DESCRIPTION_MAX_LENGTH, ENTRY_WORKSHOP_NAME_MAX_LENGTH
from app.schemas.common import DecimalAmount
from app.schemas.inventory import DecimalQuantity
from app.schemas.vehicle import MileageKm, VehicleRead

TEXT_MIN_LENGTH = 2

EntryDescription = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=TEXT_MIN_LENGTH,
        max_length=ENTRY_DESCRIPTION_MAX_LENGTH,
    ),
]
EntryWorkshopName = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=TEXT_MIN_LENGTH,
        max_length=ENTRY_WORKSHOP_NAME_MAX_LENGTH,
    ),
]


class HistorySource(StrEnum):
    WORKSHOP_ORDER = "WORKSHOP_ORDER"
    OWN_ENTRY = "OWN_ENTRY"


class CheckInRequest(BaseModel):
    mileage_km: MileageKm = Field(description="Odometer reading when the vehicle arrived")


class ServiceEntryCreate(BaseModel):
    performed_on: date = Field(description="Date of the service, not in the future")
    mileage_km: MileageKm | None = None
    maintenance_kind: MaintenanceKind | None = Field(
        default=None,
        description="Maintenance item this service counts as, if any",
    )
    description: EntryDescription
    workshop_name: EntryWorkshopName | None = None


class RemindersUpdate(BaseModel):
    enabled: bool


class ServiceInvoiceItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    name: str
    quantity: DecimalQuantity
    unit: InvoiceUnit


class ServiceInvoice(BaseModel):
    id: uuid.UUID
    number: str
    status: InvoiceStatus
    total_gross: DecimalAmount
    items: list[ServiceInvoiceItem]


class WorkshopOrderRecord(BaseModel):
    source: Literal[HistorySource.WORKSHOP_ORDER] = HistorySource.WORKSHOP_ORDER
    order_id: uuid.UUID
    order_number: int
    completed_on: date
    workshop_name: str
    service_name: str
    maintenance_kind: MaintenanceKind | None
    intake_mileage_km: int | None
    diagnosis: str | None
    invoice: ServiceInvoice | None


class OwnEntryRecord(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    source: Literal[HistorySource.OWN_ENTRY] = HistorySource.OWN_ENTRY
    id: uuid.UUID
    performed_on: date
    mileage_km: int | None
    maintenance_kind: MaintenanceKind | None
    description: str
    workshop_name: str | None
    created_at: datetime


HistoryRecord = Annotated[WorkshopOrderRecord | OwnEntryRecord, Field(discriminator="source")]


class MaintenanceStatusRead(BaseModel):
    kind: MaintenanceKind
    state: MaintenanceState
    interval_months: int
    interval_km: int | None
    last_performed_on: date | None
    last_mileage_km: int | None
    due_on: date | None
    due_mileage_km: int | None


class ServiceBookRead(BaseModel):
    vehicle: VehicleRead
    reminders_enabled: bool
    plan: list[MaintenanceStatusRead]
    history: list[HistoryRecord] = Field(
        description="Workshop orders and own entries, newest first"
    )


class StaffVehicleHistory(BaseModel):
    vehicle_id: uuid.UUID
    mileage_km: int | None = Field(description="Highest odometer reading known")
    orders: list[WorkshopOrderRecord] = Field(
        description="Completed orders of this vehicle in the workshop, newest first",
    )
