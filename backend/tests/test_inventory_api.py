from dataclasses import dataclass

import pytest
from fastapi import status
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.email import EmailTemplate
from app.models.enums import UserRole
from app.models.user import User
from app.models.workshop import Workshop
from tests.factories import (
    assign_member,
    bearer,
    create_part,
    create_user,
    create_workshop,
    login,
)
from tests.fakes import FakeTaskQueue


@dataclass
class InventorySetup:
    workshop: Workshop
    manager: User
    manager_token: str
    mechanic_token: str

    @property
    def parts_url(self) -> str:
        return f"/api/v1/workshops/{self.workshop.id}/parts"


@pytest.fixture
async def setup(client: AsyncClient, db_session: AsyncSession) -> InventorySetup:
    workshop = await create_workshop(db_session)
    manager = await create_user(db_session, email="kierownik@example.com", role=UserRole.MANAGER)
    mechanic = await create_user(db_session, email="mechanik@example.com", role=UserRole.MECHANIC)
    for member in (manager, mechanic):
        await assign_member(db_session, workshop, member)
    return InventorySetup(
        workshop=workshop,
        manager=manager,
        manager_token=await login(client, manager.email),
        mechanic_token=await login(client, mechanic.email),
    )


PART_PAYLOAD = {
    "sku": "olej-5w30",
    "name": "Olej silnikowy 5W-30",
    "unit": "LITER",
    "unit_price_net": "45.00",
    "min_quantity": "10",
    "initial_quantity": "24.5",
}


async def test_manager_adds_parts_and_staff_reads_them(
    client: AsyncClient,
    setup: InventorySetup,
) -> None:
    created = await client.post(
        setup.parts_url,
        json=PART_PAYLOAD,
        headers=bearer(setup.manager_token),
    )
    duplicate = await client.post(
        setup.parts_url,
        json=PART_PAYLOAD,
        headers=bearer(setup.manager_token),
    )
    by_mechanic = await client.post(
        setup.parts_url,
        json={**PART_PAYLOAD, "sku": "INNY"},
        headers=bearer(setup.mechanic_token),
    )
    hour_unit = await client.post(
        setup.parts_url,
        json={**PART_PAYLOAD, "sku": "GODZINA", "unit": "HOUR"},
        headers=bearer(setup.manager_token),
    )
    listed = await client.get(
        setup.parts_url,
        params={"search": "5w"},
        headers=bearer(setup.mechanic_token),
    )
    movements = await client.get(
        f"{setup.parts_url}/{created.json()['id']}/movements",
        headers=bearer(setup.mechanic_token),
    )

    assert created.status_code == status.HTTP_201_CREATED
    body = created.json()
    assert body["sku"] == "OLEJ-5W30"
    assert body["quantity"] == "24.50"
    assert body["unit_price_gross"] == "55.35"
    assert body["is_below_minimum"] is False
    assert duplicate.json()["error"]["code"] == "PART_SKU_TAKEN"
    assert by_mechanic.json()["error"]["code"] == "WORKSHOP_ACCESS_DENIED"
    assert hour_unit.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT
    assert [item["sku"] for item in listed.json()["items"]] == ["OLEJ-5W30"]
    assert [(item["reason"], item["delta"]) for item in movements.json()["items"]] == [
        ("DELIVERY", "24.50")
    ]


async def test_movements_update_stock_and_validate_input(
    client: AsyncClient,
    db_session: AsyncSession,
    setup: InventorySetup,
) -> None:
    part = await create_part(db_session, setup.workshop, sku="FILTR", name="Filtr oleju")
    url = f"{setup.parts_url}/{part.id}/movements"

    delivery = await client.post(
        url,
        json={"reason": "DELIVERY", "delta": "5"},
        headers=bearer(setup.manager_token),
    )
    correction = await client.post(
        url,
        json={"reason": "CORRECTION", "delta": "-2", "note": "Uszkodzone przy rozładunku"},
        headers=bearer(setup.manager_token),
    )
    negative_delivery = await client.post(
        url,
        json={"reason": "DELIVERY", "delta": "-1"},
        headers=bearer(setup.manager_token),
    )
    correction_without_note = await client.post(
        url,
        json={"reason": "CORRECTION", "delta": "1"},
        headers=bearer(setup.manager_token),
    )
    by_mechanic = await client.post(
        url,
        json={"reason": "DELIVERY", "delta": "1"},
        headers=bearer(setup.mechanic_token),
    )
    history = await client.get(url, headers=bearer(setup.manager_token))

    assert delivery.json()["quantity"] == "15.00"
    assert correction.json()["quantity"] == "13.00"
    assert negative_delivery.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT
    assert correction_without_note.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT
    assert by_mechanic.status_code == status.HTTP_403_FORBIDDEN
    items = history.json()["items"]
    assert [(item["reason"], item["quantity_after"]) for item in items] == [
        ("CORRECTION", "13.00"),
        ("DELIVERY", "15.00"),
    ]
    assert items[0]["note"] == "Uszkodzone przy rozładunku"
    assert items[0]["created_by"]["id"] == str(setup.manager.id)


async def test_managers_are_alerted_once_when_stock_drops_below_minimum(
    client: AsyncClient,
    db_session: AsyncSession,
    setup: InventorySetup,
    task_queue: FakeTaskQueue,
) -> None:
    part = await create_part(
        db_session,
        setup.workshop,
        sku="KLOCKI",
        name="Klocki hamulcowe przód",
        quantity="5",
        min_quantity="4",
    )
    url = f"{setup.parts_url}/{part.id}/movements"
    correction = {"reason": "CORRECTION", "note": "Inwentaryzacja"}

    above = await client.post(
        url, json={**correction, "delta": "-1"}, headers=bearer(setup.manager_token)
    )
    crossing = await client.post(
        url,
        json={**correction, "delta": "-2"},
        headers=bearer(setup.manager_token),
    )
    still_below = await client.post(
        url,
        json={**correction, "delta": "-1"},
        headers=bearer(setup.manager_token),
    )
    below_list = await client.get(
        setup.parts_url,
        params={"below_minimum": "true"},
        headers=bearer(setup.manager_token),
    )
    notifications = await client.get("/api/v1/notifications", headers=bearer(setup.manager_token))

    assert above.json()["is_below_minimum"] is False
    assert crossing.json()["is_below_minimum"] is True
    assert still_below.json()["quantity"] == "1.00"
    assert [item["sku"] for item in below_list.json()["items"]] == ["KLOCKI"]
    alerts = [item for item in notifications.json()["items"] if item["type"] == "LOW_STOCK"]
    assert len(alerts) == 1
    assert alerts[0]["payload"]["quantity"] == "2.00"
    assert alerts[0]["payload"]["min_quantity"] == "4.00"
    low_stock_emails = [job for job in task_queue.emails if job.template is EmailTemplate.LOW_STOCK]
    assert [job.recipient for job in low_stock_emails] == [setup.manager.email]


async def test_parts_are_scoped_to_the_workshop(
    client: AsyncClient,
    db_session: AsyncSession,
    setup: InventorySetup,
) -> None:
    other_workshop = await create_workshop(db_session, name="Inny Warsztat", city="Kraków")
    foreign = await create_part(db_session, other_workshop, sku="OBCA", name="Obca część")

    response = await client.get(
        f"{setup.parts_url}/{foreign.id}",
        headers=bearer(setup.manager_token),
    )
    update = await client.patch(
        f"{setup.parts_url}/{foreign.id}",
        json={"name": "Zmieniona"},
        headers=bearer(setup.manager_token),
    )

    assert response.status_code == status.HTTP_404_NOT_FOUND
    assert update.status_code == status.HTTP_404_NOT_FOUND


async def test_manager_updates_and_deactivates_parts(
    client: AsyncClient,
    db_session: AsyncSession,
    setup: InventorySetup,
) -> None:
    part = await create_part(db_session, setup.workshop, sku="SWIECA", name="Świeca")
    await create_part(db_session, setup.workshop, sku="CEWKA", name="Cewka zapłonowa")
    url = f"{setup.parts_url}/{part.id}"

    renamed = await client.patch(
        url,
        json={"name": "Świeca zapłonowa", "unit_price_net": "32.00", "min_quantity": "12"},
        headers=bearer(setup.manager_token),
    )
    conflict = await client.patch(url, json={"sku": "cewka"}, headers=bearer(setup.manager_token))
    deactivated = await client.patch(
        url,
        json={"is_active": False},
        headers=bearer(setup.manager_token),
    )
    active_list = await client.get(setup.parts_url, headers=bearer(setup.manager_token))
    full_list = await client.get(
        setup.parts_url,
        params={"include_inactive": "true"},
        headers=bearer(setup.manager_token),
    )

    assert renamed.json()["name"] == "Świeca zapłonowa"
    assert renamed.json()["is_below_minimum"] is True
    assert conflict.json()["error"]["code"] == "PART_SKU_TAKEN"
    assert deactivated.json()["is_active"] is False
    assert [item["sku"] for item in active_list.json()["items"]] == ["CEWKA"]
    assert {item["sku"] for item in full_list.json()["items"]} == {"CEWKA", "SWIECA"}
