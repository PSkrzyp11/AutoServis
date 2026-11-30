from dataclasses import dataclass
from datetime import timedelta

from fastapi import status
from httpx import AsyncClient, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.email import EmailTemplate
from app.core.time import utc_now
from app.models.appointment import Appointment
from app.models.enums import AppointmentStatus, UserRole
from app.models.user import User
from app.models.vehicle import Vehicle
from app.models.workshop import Workshop
from tests.factories import (
    assign_member,
    bearer,
    create_bay,
    create_service_type,
    create_user,
    create_vehicle,
    create_workshop,
    login,
)
from tests.fakes import FakeTaskQueue

INTAKE_MILEAGE_KM = 84250
DIAGNOSIS = "Zużyte klocki hamulcowe osi przedniej, tarcze w dobrym stanie."


@dataclass
class OrderSetup:
    workshop: Workshop
    manager: User
    mechanic: User
    other_mechanic: User
    client_user: User
    vehicle: Vehicle
    appointment: Appointment
    manager_token: str
    mechanic_token: str
    other_token: str
    client_token: str

    @property
    def orders_url(self) -> str:
        return f"/api/v1/workshops/{self.workshop.id}/orders"


async def insert_scheduled_appointment(
    db_session: AsyncSession,
    workshop: Workshop,
    vehicle: Vehicle,
    client_user: User,
    hours_ahead: int,
) -> Appointment:
    bay = await create_bay(db_session, workshop, name=f"Podnośnik {hours_ahead}")
    service_type = await create_service_type(db_session, workshop, name=f"Usługa {hours_ahead}")
    start_at = utc_now() + timedelta(hours=hours_ahead)
    appointment = Appointment(
        workshop_id=workshop.id,
        bay_id=bay.id,
        vehicle_id=vehicle.id,
        client_id=client_user.id,
        service_type_id=service_type.id,
        start_at=start_at,
        end_at=start_at + timedelta(hours=1),
        status=AppointmentStatus.SCHEDULED,
        problem_description="Piszczy przy hamowaniu",
    )
    db_session.add(appointment)
    await db_session.commit()
    return appointment


async def build_order_setup(client: AsyncClient, db_session: AsyncSession) -> OrderSetup:
    workshop = await create_workshop(db_session, name="Auto Serwis Mokotów")
    manager = await create_user(
        db_session,
        email="tomasz.wisniewski@example.com",
        full_name="Tomasz Wiśniewski",
        role=UserRole.MANAGER,
    )
    mechanic = await create_user(
        db_session,
        email="marek.kaminski@example.com",
        full_name="Marek Kamiński",
        role=UserRole.MECHANIC,
    )
    other_mechanic = await create_user(
        db_session,
        email="pawel.zielinski@example.com",
        full_name="Paweł Zieliński",
        role=UserRole.MECHANIC,
    )
    for member in (manager, mechanic, other_mechanic):
        await assign_member(db_session, workshop, member)
    client_user = await create_user(db_session, email="magdalena.jankowska@example.com")
    vehicle = await create_vehicle(db_session, client_user)
    appointment = await insert_scheduled_appointment(
        db_session,
        workshop,
        vehicle,
        client_user,
        hours_ahead=2,
    )
    return OrderSetup(
        workshop=workshop,
        manager=manager,
        mechanic=mechanic,
        other_mechanic=other_mechanic,
        client_user=client_user,
        vehicle=vehicle,
        appointment=appointment,
        manager_token=await login(client, manager.email),
        mechanic_token=await login(client, mechanic.email),
        other_token=await login(client, other_mechanic.email),
        client_token=await login(client, client_user.email),
    )


async def check_in(
    client: AsyncClient,
    setup: OrderSetup,
    appointment: Appointment,
    *,
    mileage_km: int = INTAKE_MILEAGE_KM,
) -> str:
    response = await client.post(
        f"/api/v1/workshops/{setup.workshop.id}/appointments/{appointment.id}/check-in",
        headers=bearer(setup.manager_token),
        json={"mileage_km": mileage_km},
    )
    assert response.status_code == status.HTTP_200_OK, response.text
    order_id: str = response.json()["order"]["id"]
    return order_id


async def move(
    client: AsyncClient,
    setup: OrderSetup,
    order_id: str,
    token: str,
    step: tuple[str, str],
    *,
    note: str | None = None,
) -> Response:
    target, expected = step
    payload: dict[str, str] = {"status": target, "expected_status": expected}
    if note is not None:
        payload["note"] = note
    return await client.post(
        f"{setup.orders_url}/{order_id}/status",
        json=payload,
        headers=bearer(token),
    )


async def save_diagnosis(
    client: AsyncClient,
    setup: OrderSetup,
    order_id: str,
    token: str,
) -> Response:
    return await client.put(
        f"{setup.orders_url}/{order_id}/diagnosis",
        json={"diagnosis": DIAGNOSIS},
        headers=bearer(token),
    )


def order_emails(task_queue: FakeTaskQueue) -> list[str]:
    return [
        job.context["status"]
        for job in task_queue.emails
        if job.template is EmailTemplate.ORDER_STATUS_CHANGED
    ]
