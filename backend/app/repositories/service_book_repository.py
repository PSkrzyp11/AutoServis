import uuid
from collections.abc import Sequence
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload

from app.models.appointment import Appointment
from app.models.enums import MaintenanceKind, MaintenanceState, OrderStatus
from app.models.invoice import Invoice
from app.models.service_book import MaintenanceReminder, VehicleServiceEntry
from app.models.service_order import ServiceOrder
from app.models.user import User
from app.models.vehicle import Vehicle


@dataclass(frozen=True)
class ReminderClaim:
    vehicle_id: uuid.UUID
    kind: MaintenanceKind
    state: MaintenanceState
    cycle_key: str


class ServiceBookRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def completed_orders(
        self,
        vehicle_ids: Sequence[uuid.UUID],
        workshop_id: uuid.UUID | None = None,
    ) -> Sequence[ServiceOrder]:
        if not vehicle_ids:
            return []
        query = (
            select(ServiceOrder)
            .join(Appointment, Appointment.id == ServiceOrder.appointment_id)
            .options(
                joinedload(ServiceOrder.appointment).options(
                    joinedload(Appointment.workshop),
                    joinedload(Appointment.service_type),
                ),
                selectinload(ServiceOrder.invoice).selectinload(Invoice.items),
            )
            .where(
                Appointment.vehicle_id.in_(vehicle_ids),
                ServiceOrder.status == OrderStatus.COMPLETED,
            )
            .order_by(ServiceOrder.closed_at.desc(), ServiceOrder.number.desc())
        )
        if workshop_id is not None:
            query = query.where(ServiceOrder.workshop_id == workshop_id)
        result = await self._session.execute(query)
        return result.unique().scalars().all()

    async def entries(self, vehicle_ids: Sequence[uuid.UUID]) -> Sequence[VehicleServiceEntry]:
        if not vehicle_ids:
            return []
        result = await self._session.execute(
            select(VehicleServiceEntry)
            .where(VehicleServiceEntry.vehicle_id.in_(vehicle_ids))
            .order_by(
                VehicleServiceEntry.performed_on.desc(), VehicleServiceEntry.created_at.desc()
            )
        )
        return result.scalars().all()

    def add_entry(self, entry: VehicleServiceEntry) -> None:
        self._session.add(entry)

    async def get_entry(
        self,
        vehicle_id: uuid.UUID,
        entry_id: uuid.UUID,
    ) -> VehicleServiceEntry | None:
        result = await self._session.execute(
            select(VehicleServiceEntry).where(
                VehicleServiceEntry.id == entry_id,
                VehicleServiceEntry.vehicle_id == vehicle_id,
            )
        )
        return result.scalar_one_or_none()

    async def delete_entry(self, entry: VehicleServiceEntry) -> None:
        await self._session.delete(entry)

    async def lock_vehicle(self, vehicle_id: uuid.UUID) -> Vehicle | None:
        result = await self._session.execute(
            select(Vehicle).where(Vehicle.id == vehicle_id).with_for_update()
        )
        return result.scalar_one_or_none()

    async def vehicles_with_reminders(
        self,
        after_id: uuid.UUID | None,
        limit: int,
    ) -> Sequence[tuple[Vehicle, User]]:
        query = (
            select(Vehicle, User)
            .join(User, User.id == Vehicle.owner_id)
            .where(
                Vehicle.deleted_at.is_(None),
                Vehicle.maintenance_reminders_enabled.is_(True),
                User.is_active.is_(True),
            )
            .order_by(Vehicle.id)
            .limit(limit)
        )
        if after_id is not None:
            query = query.where(Vehicle.id > after_id)
        result = await self._session.execute(query)
        return [(vehicle, owner) for vehicle, owner in result.all()]

    async def claim_reminder(self, claim: ReminderClaim) -> bool:
        statement = (
            insert(MaintenanceReminder)
            .values(
                id=uuid.uuid4(),
                vehicle_id=claim.vehicle_id,
                kind=claim.kind,
                state=claim.state,
                cycle_key=claim.cycle_key,
            )
            .on_conflict_do_nothing(
                index_elements=[
                    MaintenanceReminder.vehicle_id,
                    MaintenanceReminder.kind,
                    MaintenanceReminder.cycle_key,
                    MaintenanceReminder.state,
                ]
            )
            .returning(MaintenanceReminder.id)
        )
        return await self._session.scalar(statement) is not None
