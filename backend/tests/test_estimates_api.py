from dataclasses import dataclass
from typing import Any

import pytest
from fastapi import status
from httpx import AsyncClient, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.inventory import Part
from tests.factories import bearer, create_part, create_user, create_vehicle, login
from tests.fakes import FakeTaskQueue
from tests.order_helpers import (
    OrderSetup,
    build_order_setup,
    check_in,
    insert_scheduled_appointment,
    move,
    order_emails,
    save_diagnosis,
)


@dataclass
class EstimateSetup:
    base: OrderSetup
    order_id: str
    oil: Part
    pads: Part

    @property
    def staff_url(self) -> str:
        return f"{self.base.orders_url}/{self.order_id}/estimates"

    @property
    def client_url(self) -> str:
        return f"/api/v1/orders/{self.order_id}/estimates"


@pytest.fixture
async def setup(client: AsyncClient, db_session: AsyncSession) -> EstimateSetup:
    base = await build_order_setup(client, db_session)
    oil = await create_part(
        db_session,
        base.workshop,
        sku="OLEJ",
        name="Olej silnikowy 5W-30",
        unit_price_net="45.00",
        quantity="20",
        min_quantity="10",
    )
    pads = await create_part(
        db_session,
        base.workshop,
        sku="KLOCKI",
        name="Klocki hamulcowe przód",
        unit_price_net="180.00",
        quantity="3",
        min_quantity="2",
    )
    order_id = await check_in(client, base, base.appointment)
    await move(client, base, order_id, base.mechanic_token, ("DIAGNOSIS", "RECEIVED"))
    await save_diagnosis(client, base, order_id, base.mechanic_token)
    return EstimateSetup(base=base, order_id=order_id, oil=oil, pads=pads)


def standard_items(setup: EstimateSetup, pads_quantity: str = "1") -> list[dict[str, Any]]:
    return [
        {"type": "PART", "part_id": str(setup.oil.id), "quantity": "4.5"},
        {
            "type": "PART",
            "part_id": str(setup.pads.id),
            "quantity": pads_quantity,
            "unit_price_net": "170.00",
        },
        {"type": "LABOR", "name": "Wymiana oleju i klocków", "quantity": "2"},
    ]


async def prepare(
    client: AsyncClient,
    setup: EstimateSetup,
    items: list[dict[str, Any]],
) -> dict[str, Any]:
    token = bearer(setup.base.mechanic_token)
    created = await client.post(setup.staff_url, headers=token)
    assert created.status_code == status.HTTP_201_CREATED, created.text
    estimate_id = created.json()["id"]
    updated = await client.put(
        f"{setup.staff_url}/{estimate_id}/items",
        json={"items": items},
        headers=token,
    )
    assert updated.status_code == status.HTTP_200_OK, updated.text
    estimate: dict[str, Any] = updated.json()
    return estimate


async def prepare_and_send(
    client: AsyncClient,
    setup: EstimateSetup,
    items: list[dict[str, Any]],
) -> str:
    estimate = await prepare(client, setup, items)
    sent = await client.post(
        f"{setup.staff_url}/{estimate['id']}/send",
        headers=bearer(setup.base.mechanic_token),
    )
    assert sent.status_code == status.HTTP_200_OK, sent.text
    estimate_id: str = estimate["id"]
    return estimate_id


async def order_detail(client: AsyncClient, setup: EstimateSetup) -> dict[str, Any]:
    response = await client.get(
        f"{setup.base.orders_url}/{setup.order_id}",
        headers=bearer(setup.base.manager_token),
    )
    detail: dict[str, Any] = response.json()
    return detail


async def part_quantity(client: AsyncClient, setup: EstimateSetup, part: Part) -> str:
    response = await client.get(
        f"/api/v1/workshops/{setup.base.workshop.id}/parts/{part.id}",
        headers=bearer(setup.base.manager_token),
    )
    quantity: str = response.json()["quantity"]
    return quantity


async def accept(client: AsyncClient, setup: EstimateSetup, estimate_id: str) -> Response:
    return await client.post(
        f"{setup.client_url}/{estimate_id}/accept",
        headers=bearer(setup.base.client_token),
    )


async def test_mechanic_prepares_and_sends_an_estimate(
    client: AsyncClient,
    setup: EstimateSetup,
    task_queue: FakeTaskQueue,
) -> None:
    estimate = await prepare(client, setup, standard_items(setup))
    hidden_draft = await client.get(setup.client_url, headers=bearer(setup.base.client_token))
    sent = await client.post(
        f"{setup.staff_url}/{estimate['id']}/send",
        headers=bearer(setup.base.mechanic_token),
    )
    visible = await client.get(setup.client_url, headers=bearer(setup.base.client_token))
    order = await order_detail(client, setup)

    assert estimate["version"] == 1
    assert estimate["status"] == "DRAFT"
    oil, pads, labor = estimate["items"]
    assert (oil["unit"], oil["unit_price_net"], oil["net_amount"]) == ("PIECE", "45.00", "202.50")
    assert oil["stock_quantity"] == "20.00"
    assert pads["unit_price_net"] == "170.00"
    assert (labor["unit"], labor["unit_price_net"], labor["vat_rate"]) == (
        "HOUR",
        "150.00",
        "23.00",
    )
    assert labor["stock_quantity"] is None
    assert (estimate["parts_net"], estimate["labor_net"]) == ("372.50", "300.00")
    assert (estimate["total_net"], estimate["total_vat"], estimate["total_gross"]) == (
        "672.50",
        "154.68",
        "827.18",
    )
    assert hidden_draft.json() == []
    assert sent.json()["status"] == "SENT"
    assert order["status"] == "WAITING_FOR_APPROVAL"
    assert order["allowed_transitions"] == ["CANCELLED"]
    assert order_emails(task_queue) == ["WAITING_FOR_APPROVAL"]
    client_estimate = visible.json()[0]
    assert client_estimate["total_gross"] == "827.18"
    assert "stock_quantity" not in client_estimate["items"][0]


async def test_estimate_rules_are_enforced(
    client: AsyncClient,
    db_session: AsyncSession,
    setup: EstimateSetup,
) -> None:
    token = bearer(setup.base.mechanic_token)
    empty = await prepare(client, setup, [])
    second_draft = await client.post(setup.staff_url, headers=token)
    send_empty = await client.post(f"{setup.staff_url}/{empty['id']}/send", headers=token)
    inactive = await create_part(db_session, setup.base.workshop, sku="STARA", name="Stara część")
    inactive.is_active = False
    await db_session.commit()
    with_inactive = await client.put(
        f"{setup.staff_url}/{empty['id']}/items",
        json={"items": [{"type": "PART", "part_id": str(inactive.id), "quantity": "1"}]},
        headers=token,
    )
    by_other_mechanic = await client.put(
        f"{setup.staff_url}/{empty['id']}/items",
        json={"items": standard_items(setup)},
        headers=bearer(setup.base.other_token),
    )

    other_appointment = await insert_scheduled_appointment(
        db_session,
        setup.base.workshop,
        setup.base.vehicle,
        setup.base.client_user,
        hours_ahead=6,
    )
    other_order_id = await check_in(client, setup.base, other_appointment)
    await move(
        client,
        setup.base,
        other_order_id,
        setup.base.mechanic_token,
        ("DIAGNOSIS", "RECEIVED"),
    )
    other_url = f"{setup.base.orders_url}/{other_order_id}/estimates"
    other_draft = await client.post(other_url, headers=token)
    await client.put(
        f"{other_url}/{other_draft.json()['id']}/items",
        json={"items": standard_items(setup)},
        headers=token,
    )
    without_diagnosis = await client.post(
        f"{other_url}/{other_draft.json()['id']}/send",
        headers=token,
    )

    assert second_draft.json()["error"]["code"] == "ESTIMATE_ALREADY_OPEN"
    assert send_empty.json()["error"]["code"] == "ESTIMATE_EMPTY"
    assert with_inactive.json()["error"]["code"] == "PART_NOT_AVAILABLE"
    assert by_other_mechanic.json()["error"]["code"] == "ORDER_NOT_ASSIGNED_TO_YOU"
    assert without_diagnosis.json()["error"]["code"] == "DIAGNOSIS_REQUIRED"


async def test_client_acceptance_takes_parts_from_stock(
    client: AsyncClient,
    setup: EstimateSetup,
) -> None:
    estimate_id = await prepare_and_send(client, setup, standard_items(setup))

    accepted = await accept(client, setup, estimate_id)
    again = await accept(client, setup, estimate_id)
    edit_after = await client.put(
        f"{setup.staff_url}/{estimate_id}/items",
        json={"items": []},
        headers=bearer(setup.base.mechanic_token),
    )
    order = await order_detail(client, setup)
    movements = await client.get(
        f"/api/v1/workshops/{setup.base.workshop.id}/parts/{setup.oil.id}/movements",
        headers=bearer(setup.base.manager_token),
    )
    mechanic_notifications = await client.get(
        "/api/v1/notifications",
        headers=bearer(setup.base.mechanic_token),
    )

    assert accepted.json()["status"] == "ACCEPTED"
    assert accepted.json()["decided_on_behalf"] is False
    assert again.json()["error"]["code"] == "ESTIMATE_NOT_PENDING"
    assert edit_after.json()["error"]["code"] == "ESTIMATE_NOT_EDITABLE"
    assert order["status"] == "IN_PROGRESS"
    assert await part_quantity(client, setup, setup.oil) == "15.50"
    assert await part_quantity(client, setup, setup.pads) == "2.00"
    latest = movements.json()["items"][0]
    assert (latest["reason"], latest["delta"], latest["order_id"]) == (
        "ESTIMATE_ACCEPTED",
        "-4.50",
        setup.order_id,
    )
    decided = mechanic_notifications.json()["items"][0]
    assert decided["type"] == "ESTIMATE_DECIDED"
    assert decided["payload"]["accepted"] is True
    assert decided["payload"]["decided_by"] == "Jan Kowalski"


async def test_missing_parts_send_the_order_to_waiting_for_parts(
    client: AsyncClient,
    setup: EstimateSetup,
) -> None:
    estimate_id = await prepare_and_send(client, setup, standard_items(setup, pads_quantity="4"))

    await accept(client, setup, estimate_id)
    order = await order_detail(client, setup)
    below_minimum = await client.get(
        f"/api/v1/workshops/{setup.base.workshop.id}/parts",
        params={"below_minimum": "true"},
        headers=bearer(setup.base.manager_token),
    )
    manager_notifications = await client.get(
        "/api/v1/notifications",
        headers=bearer(setup.base.manager_token),
    )
    resumed = await move(
        client,
        setup.base,
        setup.order_id,
        setup.base.mechanic_token,
        ("IN_PROGRESS", "WAITING_FOR_PARTS"),
    )

    assert order["status"] == "WAITING_FOR_PARTS"
    assert await part_quantity(client, setup, setup.pads) == "-1.00"
    assert [item["sku"] for item in below_minimum.json()["items"]] == ["KLOCKI"]
    alert_types = {item["type"] for item in manager_notifications.json()["items"]}
    assert "LOW_STOCK" in alert_types
    assert resumed.json()["status"] == "IN_PROGRESS"


async def test_rejection_returns_to_diagnosis_and_next_version_copies_items(
    client: AsyncClient,
    setup: EstimateSetup,
) -> None:
    estimate_id = await prepare_and_send(client, setup, standard_items(setup))

    rejected = await client.post(
        f"{setup.client_url}/{estimate_id}/reject",
        json={"reason": "Za drogo, proszę bez wymiany klocków"},
        headers=bearer(setup.base.client_token),
    )
    order = await order_detail(client, setup)
    second = await client.post(setup.staff_url, headers=bearer(setup.base.mechanic_token))
    versions = await client.get(setup.staff_url, headers=bearer(setup.base.mechanic_token))

    assert rejected.json()["status"] == "REJECTED"
    assert rejected.json()["decision_note"] == "Za drogo, proszę bez wymiany klocków"
    assert order["status"] == "DIAGNOSIS"
    assert order["history"][-1]["note"] == "Za drogo, proszę bez wymiany klocków"
    assert await part_quantity(client, setup, setup.oil) == "20.00"
    assert second.json()["version"] == 2
    assert [item["name"] for item in second.json()["items"]] == [
        "Olej silnikowy 5W-30",
        "Klocki hamulcowe przód",
        "Wymiana oleju i klocków",
    ]
    assert second.json()["total_gross"] == "827.18"
    assert [(item["version"], item["status"]) for item in versions.json()] == [
        (2, "DRAFT"),
        (1, "REJECTED"),
    ]


async def test_manager_records_a_phone_decision(
    client: AsyncClient,
    setup: EstimateSetup,
) -> None:
    estimate_id = await prepare_and_send(client, setup, standard_items(setup))
    url = f"{setup.staff_url}/{estimate_id}/decision"

    by_mechanic = await client.post(
        url,
        json={"decision": "ACCEPT", "note": "Telefon"},
        headers=bearer(setup.base.mechanic_token),
    )
    without_note = await client.post(
        url,
        json={"decision": "ACCEPT"},
        headers=bearer(setup.base.manager_token),
    )
    decided = await client.post(
        url,
        json={"decision": "ACCEPT", "note": "Klient zaakceptował telefonicznie o 10:15"},
        headers=bearer(setup.base.manager_token),
    )
    order = await order_detail(client, setup)

    assert by_mechanic.json()["error"]["code"] == "WORKSHOP_ACCESS_DENIED"
    assert without_note.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT
    body = decided.json()
    assert body["status"] == "ACCEPTED"
    assert body["decided_on_behalf"] is True
    assert body["decided_by"]["full_name"] == "Tomasz Wiśniewski"
    assert order["status"] == "IN_PROGRESS"
    assert order["history"][-1]["note"] == "Klient zaakceptował telefonicznie o 10:15"


async def test_estimates_are_private_to_the_order_client(
    client: AsyncClient,
    db_session: AsyncSession,
    setup: EstimateSetup,
) -> None:
    estimate_id = await prepare_and_send(client, setup, standard_items(setup))
    stranger = await create_user(db_session, email="piotr.mazur@example.com")
    await create_vehicle(db_session, stranger, plate_number="WE3K721")
    stranger_token = await login(client, stranger.email)

    listed = await client.get(setup.client_url, headers=bearer(stranger_token))
    accepted = await client.post(
        f"{setup.client_url}/{estimate_id}/accept",
        headers=bearer(stranger_token),
    )

    assert listed.status_code == status.HTTP_404_NOT_FOUND
    assert accepted.status_code == status.HTTP_404_NOT_FOUND


async def test_full_workflow_reaches_completion(
    client: AsyncClient,
    setup: EstimateSetup,
    task_queue: FakeTaskQueue,
) -> None:
    estimate_id = await prepare_and_send(client, setup, standard_items(setup))
    await accept(client, setup, estimate_id)
    token = setup.base.mechanic_token

    ready = await move(client, setup.base, setup.order_id, token, ("READY", "IN_PROGRESS"))
    completed = await move(client, setup.base, setup.order_id, token, ("COMPLETED", "READY"))
    after_close = await save_diagnosis(client, setup.base, setup.order_id, token)

    assert ready.json()["status"] == "READY"
    final = completed.json()
    assert final["closed_at"] is not None
    assert [entry["to_status"] for entry in final["history"]] == [
        "RECEIVED",
        "DIAGNOSIS",
        "WAITING_FOR_APPROVAL",
        "IN_PROGRESS",
        "READY",
        "COMPLETED",
    ]
    assert order_emails(task_queue) == ["WAITING_FOR_APPROVAL", "READY"]
    assert after_close.json()["error"]["code"] == "ORDER_CLOSED"
