from datetime import timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.time import utc_now
from app.models.appointment import Appointment
from app.models.enums import AppointmentStatus, MaintenanceKind, OrderStatus
from app.models.service_order import ServiceOrder
from app.models.user import User
from app.models.vehicle import Vehicle
from app.models.workshop import Workshop
from tests.factories import create_bay, create_service_type


async def insert_completed_order(
    db_session: AsyncSession,
    workshop: Workshop,
    vehicle: Vehicle,
    owner: User,
    *,
    days_ago: int,
    maintenance_kind: MaintenanceKind | None,
    intake_mileage_km: int | None,
) -> ServiceOrder:
    bay = await create_bay(db_session, workshop, name=f"Stanowisko {days_ago}")
    service_type = await create_service_type(
        db_session,
        workshop,
        name=f"Usługa sprzed {days_ago} dni",
        maintenance_kind=maintenance_kind,
    )
    start_at = utc_now() - timedelta(days=days_ago)
    appointment = Appointment(
        workshop_id=workshop.id,
        bay_id=bay.id,
        vehicle_id=vehicle.id,
        client_id=owner.id,
        service_type_id=service_type.id,
        start_at=start_at,
        end_at=start_at + timedelta(hours=1),
        status=AppointmentStatus.CHECKED_IN,
    )
    db_session.add(appointment)
    await db_session.flush()
    closed_at = start_at + timedelta(hours=4)
    order = ServiceOrder(
        workshop_id=workshop.id,
        appointment_id=appointment.id,
        status=OrderStatus.COMPLETED,
        diagnosis="Wymiana wykonana zgodnie z zaleceniami producenta.",
        intake_mileage_km=intake_mileage_km,
        status_changed_at=closed_at,
        closed_at=closed_at,
        created_at=start_at,
    )
    db_session.add(order)
    await db_session.commit()
    return order
