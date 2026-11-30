from dataclasses import dataclass

from fastapi import status
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.inventory import Part
from tests.factories import bearer, create_part
from tests.order_helpers import OrderSetup, check_in, move, save_diagnosis


@dataclass
class RepairedOrder:
    order_id: str
    pads: Part


async def accepted_repair(
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
) -> RepairedOrder:
    pads = await create_part(
        db_session,
        setup.workshop,
        sku="KLOCKI-PRZOD",
        name="Klocki hamulcowe przód",
        unit_price_net="180.00",
        quantity="5",
    )
    order_id = await check_in(client, setup, setup.appointment)
    await move(client, setup, order_id, setup.mechanic_token, ("DIAGNOSIS", "RECEIVED"))
    await save_diagnosis(client, setup, order_id, setup.mechanic_token)
    estimates_url = f"{setup.orders_url}/{order_id}/estimates"
    draft = await client.post(estimates_url, headers=bearer(setup.mechanic_token))
    estimate_id = draft.json()["id"]
    await client.put(
        f"{estimates_url}/{estimate_id}/items",
        json={
            "items": [
                {"type": "PART", "part_id": str(pads.id), "quantity": "1"},
                {"type": "LABOR", "name": "Wymiana klocków", "quantity": "1.5"},
            ]
        },
        headers=bearer(setup.mechanic_token),
    )
    await client.post(f"{estimates_url}/{estimate_id}/send", headers=bearer(setup.mechanic_token))
    accepted = await client.post(
        f"/api/v1/orders/{order_id}/estimates/{estimate_id}/accept",
        headers=bearer(setup.client_token),
    )
    assert accepted.status_code == status.HTTP_200_OK, accepted.text
    return RepairedOrder(order_id=order_id, pads=pads)


async def finish_repair(client: AsyncClient, setup: OrderSetup, order_id: str) -> None:
    response = await move(
        client,
        setup,
        order_id,
        setup.mechanic_token,
        ("READY", "IN_PROGRESS"),
    )
    assert response.status_code == status.HTTP_200_OK, response.text
