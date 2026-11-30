import asyncio
import uuid
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date
from zoneinfo import ZoneInfo

from fastapi import status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, ErrorCode, NotFoundError
from app.core.logging import get_logger
from app.core.time import utc_now
from app.models.service_book import VehicleServiceEntry
from app.models.service_order import ServiceOrder
from app.models.user import User
from app.models.vehicle import Vehicle
from app.models.workshop import Workshop
from app.repositories.order_repository import OrderRepository
from app.repositories.service_book_repository import ServiceBookRepository
from app.repositories.vehicle_repository import VehicleRepository
from app.schemas.service_book import (
    HistoryRecord,
    MaintenanceStatusRead,
    OwnEntryRecord,
    ServiceBookRead,
    ServiceEntryCreate,
    ServiceInvoice,
    ServiceInvoiceItem,
    StaffVehicleHistory,
    WorkshopOrderRecord,
)
from app.schemas.vehicle import VehicleRead
from app.services.invoice_document import render_pdf
from app.services.maintenance_schedule import MaintenanceEvent, MaintenanceStatus, maintenance_plan
from app.services.order_service import order_not_found
from app.services.service_book_document import ServiceBookDocumentRenderer

SERVICE_BOOK_TIME_ZONE = ZoneInfo("Europe/Warsaw")

logger = get_logger()


@dataclass(frozen=True)
class ServiceBookDocument:
    file_name: str
    content: bytes


def vehicle_not_found() -> NotFoundError:
    return NotFoundError("Vehicle not found")


def completion_date(order: ServiceOrder) -> date:
    closed_at = order.closed_at or order.status_changed_at
    timezone = ZoneInfo(order.appointment.workshop.timezone)
    return closed_at.astimezone(timezone).date()


def order_record(order: ServiceOrder) -> WorkshopOrderRecord:
    appointment = order.appointment
    invoice = order.invoice
    return WorkshopOrderRecord(
        order_id=order.id,
        order_number=order.number,
        completed_on=completion_date(order),
        workshop_name=appointment.workshop.name,
        service_name=appointment.service_type.name,
        maintenance_kind=appointment.service_type.maintenance_kind,
        intake_mileage_km=order.intake_mileage_km,
        diagnosis=order.diagnosis,
        invoice=(
            ServiceInvoice(
                id=invoice.id,
                number=invoice.number,
                status=invoice.status,
                total_gross=invoice.total_gross,
                items=[ServiceInvoiceItem.model_validate(item) for item in invoice.items],
            )
            if invoice
            else None
        ),
    )


def maintenance_events(
    orders: Iterable[ServiceOrder],
    entries: Iterable[VehicleServiceEntry],
) -> list[MaintenanceEvent]:
    events = [
        MaintenanceEvent(
            kind=kind,
            performed_on=completion_date(order),
            mileage_km=order.intake_mileage_km,
        )
        for order in orders
        if (kind := order.appointment.service_type.maintenance_kind) is not None
    ]
    events.extend(
        MaintenanceEvent(
            kind=entry.maintenance_kind,
            performed_on=entry.performed_on,
            mileage_km=entry.mileage_km,
        )
        for entry in entries
        if entry.maintenance_kind is not None
    )
    return events


def status_read(item: MaintenanceStatus) -> MaintenanceStatusRead:
    return MaintenanceStatusRead(
        kind=item.rule.kind,
        state=item.state,
        interval_months=item.rule.months,
        interval_km=item.rule.kilometres,
        last_performed_on=item.last_performed_on,
        last_mileage_km=item.last_mileage_km,
        due_on=item.due_on,
        due_mileage_km=item.due_mileage_km,
    )


def merged_history(
    orders: Sequence[ServiceOrder],
    entries: Sequence[VehicleServiceEntry],
) -> list[HistoryRecord]:
    records: list[HistoryRecord] = [order_record(order) for order in orders]
    records.extend(OwnEntryRecord.model_validate(entry) for entry in entries)
    return sorted(
        records,
        key=lambda record: (
            record.completed_on if isinstance(record, WorkshopOrderRecord) else record.performed_on
        ),
        reverse=True,
    )


def local_today() -> date:
    return utc_now().astimezone(SERVICE_BOOK_TIME_ZONE).date()


class ServiceBookService:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session
        self._book = ServiceBookRepository(session)
        self._vehicles = VehicleRepository(session)
        self._orders = OrderRepository(session)

    async def get(self, owner: User, vehicle_id: uuid.UUID) -> ServiceBookRead:
        vehicle = await self._owned_vehicle(owner, vehicle_id)
        orders = await self._book.completed_orders([vehicle.id])
        entries = await self._book.entries([vehicle.id])
        plan = maintenance_plan(
            maintenance_events(orders, entries),
            current_mileage_km=vehicle.mileage_km,
            today=local_today(),
        )
        return ServiceBookRead(
            vehicle=VehicleRead.model_validate(vehicle),
            reminders_enabled=vehicle.maintenance_reminders_enabled,
            plan=[status_read(item) for item in plan],
            history=merged_history(orders, entries),
        )

    async def add_entry(
        self,
        owner: User,
        vehicle_id: uuid.UUID,
        payload: ServiceEntryCreate,
    ) -> VehicleServiceEntry:
        vehicle = await self._owned_vehicle(owner, vehicle_id)
        if payload.performed_on > local_today():
            raise AppError(
                ErrorCode.VALIDATION_ERROR,
                "The service date cannot be in the future",
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                details={"fields": [{"field": "performed_on", "code": "future_date"}]},
            )
        entry = VehicleServiceEntry(
            id=uuid.uuid4(),
            vehicle_id=vehicle.id,
            performed_on=payload.performed_on,
            mileage_km=payload.mileage_km,
            maintenance_kind=payload.maintenance_kind,
            description=payload.description,
            workshop_name=payload.workshop_name,
        )
        self._book.add_entry(entry)
        if payload.mileage_km is not None and payload.mileage_km > (vehicle.mileage_km or 0):
            vehicle.mileage_km = payload.mileage_km
        await self._session.commit()
        logger.info("service_entry_added", vehicle_id=str(vehicle.id))
        return entry

    async def delete_entry(self, owner: User, vehicle_id: uuid.UUID, entry_id: uuid.UUID) -> None:
        vehicle = await self._owned_vehicle(owner, vehicle_id)
        entry = await self._book.get_entry(vehicle.id, entry_id)
        if entry is None:
            raise NotFoundError("Service entry not found")
        await self._book.delete_entry(entry)
        await self._session.commit()

    async def set_reminders(
        self, owner: User, vehicle_id: uuid.UUID, enabled: bool
    ) -> ServiceBookRead:
        vehicle = await self._owned_vehicle(owner, vehicle_id)
        vehicle.maintenance_reminders_enabled = enabled
        await self._session.commit()
        return await self.get(owner, vehicle_id)

    async def document(self, owner: User, vehicle_id: uuid.UUID) -> ServiceBookDocument:
        book = await self.get(owner, vehicle_id)
        html = ServiceBookDocumentRenderer().render_html(book, owner, local_today())
        content = await asyncio.to_thread(render_pdf, html)
        plate = book.vehicle.plate_number.replace(" ", "")
        return ServiceBookDocument(file_name=f"ksiazka-serwisowa-{plate}.pdf", content=content)

    async def staff_history(self, workshop: Workshop, order_id: uuid.UUID) -> StaffVehicleHistory:
        order = await self._orders.get_detailed(order_id)
        if order is None or order.workshop_id != workshop.id:
            raise order_not_found()
        vehicle_id = order.appointment.vehicle_id
        orders = await self._book.completed_orders([vehicle_id], workshop.id)
        return StaffVehicleHistory(
            vehicle_id=vehicle_id,
            mileage_km=order.appointment.vehicle.mileage_km,
            orders=[order_record(item) for item in orders if item.id != order.id],
        )

    async def _owned_vehicle(self, owner: User, vehicle_id: uuid.UUID) -> Vehicle:
        vehicle = await self._vehicles.get_for_owner(owner.id, vehicle_id)
        if vehicle is None:
            raise vehicle_not_found()
        return vehicle
