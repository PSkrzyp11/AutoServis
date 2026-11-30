import uuid
from datetime import timedelta
from typing import Any

import pytest
from fastapi import status
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.enums import MaintenanceKind, UserRole
from app.services.service_book_service import local_today
from tests.factories import (
    assign_member,
    bearer,
    create_user,
    create_workshop,
    login,
)
from tests.invoice_helpers import accepted_repair, finish_repair
from tests.order_helpers import OrderSetup, build_order_setup, check_in, move
from tests.service_book_helpers import insert_completed_order

RECORDED_MILEAGE_KM = 90_000


@pytest.fixture
async def setup(client: AsyncClient, db_session: AsyncSession) -> OrderSetup:
    order_setup = await build_order_setup(client, db_session)
    order_setup.vehicle.mileage_km = RECORDED_MILEAGE_KM
    await db_session.commit()
    return order_setup


def book_url(setup: OrderSetup) -> str:
    return f"/api/v1/vehicles/{setup.vehicle.id}/service-book"


def plan_item(body: dict[str, Any], kind: MaintenanceKind) -> dict[str, Any]:
    return next(item for item in body["plan"] if item["kind"] == kind.value)


async def test_service_book_combines_workshop_orders_and_own_entries(
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
) -> None:
    order = await insert_completed_order(
        db_session,
        setup.workshop,
        setup.vehicle,
        setup.client_user,
        days_ago=40,
        maintenance_kind=MaintenanceKind.OIL_CHANGE,
        intake_mileage_km=88_000,
    )
    inspection_on = local_today() - timedelta(days=400)
    created = await client.post(
        f"{book_url(setup)}/entries",
        json={
            "performed_on": inspection_on.isoformat(),
            "mileage_km": 76_000,
            "maintenance_kind": "TECHNICAL_INSPECTION",
            "description": "Badanie techniczne na stacji kontroli",
            "workshop_name": "SKP Ursynów",
        },
        headers=bearer(setup.client_token),
    )

    response = await client.get(book_url(setup), headers=bearer(setup.client_token))

    assert created.status_code == status.HTTP_201_CREATED, created.text
    assert response.status_code == status.HTTP_200_OK
    body = response.json()
    assert body["reminders_enabled"] is True
    assert [record["source"] for record in body["history"]] == ["WORKSHOP_ORDER", "OWN_ENTRY"]
    workshop_record = body["history"][0]
    assert workshop_record["order_id"] == str(order.id)
    assert workshop_record["workshop_name"] == setup.workshop.name
    assert workshop_record["intake_mileage_km"] == 88_000
    assert workshop_record["maintenance_kind"] == "OIL_CHANGE"
    oil = plan_item(body, MaintenanceKind.OIL_CHANGE)
    assert oil["state"] == "OK"
    assert oil["due_mileage_km"] == 103_000
    assert oil["interval_km"] == 15_000
    inspection = plan_item(body, MaintenanceKind.TECHNICAL_INSPECTION)
    assert inspection["state"] == "OVERDUE"
    assert inspection["last_performed_on"] == inspection_on.isoformat()
    assert plan_item(body, MaintenanceKind.TIMING_BELT)["state"] == "UNKNOWN"


async def test_completed_order_shows_its_invoice(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    order_setup = await build_order_setup(client, db_session)
    repair = await accepted_repair(client, db_session, order_setup)
    await finish_repair(client, order_setup, repair.order_id)
    completed = await move(
        client,
        order_setup,
        repair.order_id,
        order_setup.manager_token,
        ("COMPLETED", "READY"),
    )

    response = await client.get(book_url(order_setup), headers=bearer(order_setup.client_token))

    assert completed.status_code == status.HTTP_200_OK, completed.text
    [record] = response.json()["history"]
    assert record["order_id"] == repair.order_id
    assert record["invoice"]["number"].startswith("FV/")
    assert [item["name"] for item in record["invoice"]["items"]][1:] == [
        "Klocki hamulcowe przód",
        "Wymiana klocków",
    ]


async def test_service_book_is_private_to_the_owner(
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
) -> None:
    stranger = await create_user(db_session, email="obcy.klient@example.com")
    token = await login(client, stranger.email)

    read = await client.get(book_url(setup), headers=bearer(token))
    staff_read = await client.get(book_url(setup), headers=bearer(setup.manager_token))
    unknown = await client.get(
        f"/api/v1/vehicles/{uuid.uuid4()}/service-book",
        headers=bearer(setup.client_token),
    )
    anonymous = await client.get(book_url(setup))

    assert read.status_code == status.HTTP_404_NOT_FOUND
    assert staff_read.status_code == status.HTTP_404_NOT_FOUND
    assert unknown.status_code == status.HTTP_404_NOT_FOUND
    assert anonymous.status_code == status.HTTP_401_UNAUTHORIZED


async def test_own_entry_cannot_be_dated_in_the_future(
    client: AsyncClient,
    setup: OrderSetup,
) -> None:
    tomorrow = local_today() + timedelta(days=1)

    future = await client.post(
        f"{book_url(setup)}/entries",
        json={"performed_on": tomorrow.isoformat(), "description": "Wymiana oleju"},
        headers=bearer(setup.client_token),
    )
    blank = await client.post(
        f"{book_url(setup)}/entries",
        json={"performed_on": local_today().isoformat(), "description": " "},
        headers=bearer(setup.client_token),
    )

    assert future.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT
    assert future.json()["error"]["details"]["fields"] == [
        {"field": "performed_on", "code": "future_date"}
    ]
    assert blank.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT


async def test_own_entry_updates_mileage_and_can_be_removed(
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
) -> None:
    created = await client.post(
        f"{book_url(setup)}/entries",
        json={
            "performed_on": local_today().isoformat(),
            "mileage_km": 95_500,
            "description": "Wymiana żarówek",
        },
        headers=bearer(setup.client_token),
    )
    entry_url = f"{book_url(setup)}/entries/{created.json()['id']}"
    stranger = await create_user(db_session, email="inny.klient@example.com")
    stranger_token = await login(client, stranger.email)

    after_add = await client.get(book_url(setup), headers=bearer(setup.client_token))
    foreign_delete = await client.delete(entry_url, headers=bearer(stranger_token))
    deleted = await client.delete(entry_url, headers=bearer(setup.client_token))
    deleted_again = await client.delete(entry_url, headers=bearer(setup.client_token))
    after_delete = await client.get(book_url(setup), headers=bearer(setup.client_token))

    assert after_add.json()["vehicle"]["mileage_km"] == 95_500
    assert foreign_delete.status_code == status.HTTP_404_NOT_FOUND
    assert deleted.status_code == status.HTTP_204_NO_CONTENT
    assert deleted_again.status_code == status.HTTP_404_NOT_FOUND
    assert after_delete.json()["history"] == []


async def test_reminders_can_be_turned_off_per_vehicle(
    client: AsyncClient,
    setup: OrderSetup,
) -> None:
    turned_off = await client.put(
        f"{book_url(setup)}/reminders",
        json={"enabled": False},
        headers=bearer(setup.client_token),
    )
    read = await client.get(book_url(setup), headers=bearer(setup.client_token))

    assert turned_off.status_code == status.HTTP_200_OK
    assert turned_off.json()["reminders_enabled"] is False
    assert read.json()["reminders_enabled"] is False


async def test_service_book_pdf_is_generated_on_request(
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
) -> None:
    await insert_completed_order(
        db_session,
        setup.workshop,
        setup.vehicle,
        setup.client_user,
        days_ago=10,
        maintenance_kind=MaintenanceKind.AIR_CONDITIONING,
        intake_mileage_km=89_500,
    )

    response = await client.get(f"{book_url(setup)}/pdf", headers=bearer(setup.client_token))

    assert response.status_code == status.HTTP_200_OK
    assert response.headers["content-type"] == "application/pdf"
    plate = setup.vehicle.plate_number.replace(" ", "")
    assert f"ksiazka-serwisowa-{plate}.pdf" in response.headers["content-disposition"]
    assert response.content.startswith(b"%PDF")


async def test_check_in_records_mileage_never_lower_than_known(
    client: AsyncClient,
    setup: OrderSetup,
) -> None:
    url = f"/api/v1/workshops/{setup.workshop.id}/appointments/{setup.appointment.id}/check-in"

    missing = await client.post(url, headers=bearer(setup.manager_token))
    lower = await client.post(
        url,
        json={"mileage_km": RECORDED_MILEAGE_KM - 1},
        headers=bearer(setup.manager_token),
    )
    order_id = await check_in(client, setup, setup.appointment, mileage_km=91_200)
    order = await client.get(
        f"{setup.orders_url}/{order_id}",
        headers=bearer(setup.manager_token),
    )
    book = await client.get(book_url(setup), headers=bearer(setup.client_token))

    assert missing.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT
    assert lower.status_code == status.HTTP_409_CONFLICT
    assert lower.json()["error"]["code"] == "MILEAGE_LOWER_THAN_RECORDED"
    assert lower.json()["error"]["details"]["recorded_mileage_km"] == RECORDED_MILEAGE_KM
    assert order.json()["intake_mileage_km"] == 91_200
    assert book.json()["vehicle"]["mileage_km"] == 91_200


async def test_staff_history_lists_only_this_workshop(
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
) -> None:
    own_visit = await insert_completed_order(
        db_session,
        setup.workshop,
        setup.vehicle,
        setup.client_user,
        days_ago=30,
        maintenance_kind=MaintenanceKind.OIL_CHANGE,
        intake_mileage_km=85_000,
    )
    other_workshop = await create_workshop(db_session, name="Garaż Praga")
    await insert_completed_order(
        db_session,
        other_workshop,
        setup.vehicle,
        setup.client_user,
        days_ago=60,
        maintenance_kind=MaintenanceKind.BRAKE_FLUID,
        intake_mileage_km=82_000,
    )
    await client.post(
        f"{book_url(setup)}/entries",
        json={"performed_on": local_today().isoformat(), "description": "Mycie podwozia"},
        headers=bearer(setup.client_token),
    )
    order_id = await check_in(client, setup, setup.appointment, mileage_km=92_000)
    outsider = await create_user(
        db_session,
        email="mechanik.praga@example.com",
        role=UserRole.MECHANIC,
    )
    await assign_member(db_session, other_workshop, outsider)
    outsider_token = await login(client, outsider.email)
    history_url = f"{setup.orders_url}/{order_id}/vehicle-history"

    history = await client.get(history_url, headers=bearer(setup.mechanic_token))
    foreign = await client.get(history_url, headers=bearer(outsider_token))
    as_client = await client.get(history_url, headers=bearer(setup.client_token))

    assert history.status_code == status.HTTP_200_OK
    body = history.json()
    assert body["vehicle_id"] == str(setup.vehicle.id)
    assert [record["order_id"] for record in body["orders"]] == [str(own_visit.id)]
    assert foreign.status_code == status.HTTP_403_FORBIDDEN
    assert as_client.status_code == status.HTTP_403_FORBIDDEN


async def test_manager_tags_service_type_with_maintenance_kind(
    client: AsyncClient,
    setup: OrderSetup,
) -> None:
    url = f"/api/v1/workshops/{setup.workshop.id}/service-types"

    created = await client.post(
        url,
        json={
            "name": "Wymiana płynu hamulcowego",
            "duration_minutes": 45,
            "base_price_net": "149.00",
            "vat_rate": "23",
            "maintenance_kind": "BRAKE_FLUID",
        },
        headers=bearer(setup.manager_token),
    )
    cleared = await client.patch(
        f"{url}/{created.json()['id']}",
        json={"maintenance_kind": None},
        headers=bearer(setup.manager_token),
    )

    assert created.status_code == status.HTTP_201_CREATED, created.text
    assert created.json()["maintenance_kind"] == "BRAKE_FLUID"
    assert cleared.json()["maintenance_kind"] is None
