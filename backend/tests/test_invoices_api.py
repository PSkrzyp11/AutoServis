import uuid
from datetime import date, timedelta

import pytest
from fastapi import status
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.email import EmailTemplate
from app.models.invoice import BillingProfile
from app.services.invoice_issuer import local_today
from tests.factories import bearer, create_user, login
from tests.fakes import FakeTaskQueue
from tests.invoice_helpers import accepted_repair, finish_repair
from tests.order_helpers import OrderSetup, build_order_setup, check_in

PAYMENT_DAYS = 7


@pytest.fixture
async def setup(client: AsyncClient, db_session: AsyncSession) -> OrderSetup:
    return await build_order_setup(client, db_session)


def expected_number(sequence: int) -> str:
    today = local_today("Europe/Warsaw")
    return f"FV/{today.year}/{today.month:02d}/{sequence:04d}"


async def test_invoice_is_issued_when_the_order_is_ready(
    *,
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
    task_queue: FakeTaskQueue,
) -> None:
    repair = await accepted_repair(client, db_session, setup)
    await finish_repair(client, setup, repair.order_id)

    detail = await client.get(
        f"{setup.orders_url}/{repair.order_id}",
        headers=bearer(setup.manager_token),
    )
    summary = detail.json()["invoice"]
    assert summary["number"] == expected_number(1)
    assert summary["status"] == "ISSUED"
    assert task_queue.invoices == [uuid.UUID(summary["id"])]

    response = await client.get(
        f"/api/v1/orders/{repair.order_id}/invoice",
        headers=bearer(setup.client_token),
    )
    assert response.status_code == status.HTTP_200_OK
    invoice = response.json()
    assert [(item["name"], item["unit"]) for item in invoice["items"]] == [
        ("Usługa 2", "SERVICE"),
        ("Klocki hamulcowe przód", "PIECE"),
        ("Wymiana klocków", "HOUR"),
    ]
    assert [item["net_amount"] for item in invoice["items"]] == ["199.00", "180.00", "225.00"]
    assert invoice["total_net"] == "604.00"
    assert invoice["total_vat"] == "138.92"
    assert invoice["total_gross"] == "742.92"
    assert invoice["vat_summary"] == [
        {
            "vat_rate": "23.00",
            "net_amount": "604.00",
            "vat_amount": "138.92",
            "gross_amount": "742.92",
        }
    ]
    assert invoice["seller"]["name"] == setup.workshop.name
    assert invoice["buyer"]["name"] == setup.client_user.full_name
    assert invoice["buyer"]["tax_id"] is None
    assert invoice["buyer_email"] == setup.client_user.email
    assert date.fromisoformat(invoice["due_date"]) - date.fromisoformat(
        invoice["issue_date"]
    ) == timedelta(days=PAYMENT_DAYS)
    assert invoice["pdf_ready"] is False


async def test_company_billing_details_are_copied_to_the_invoice(
    *,
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
) -> None:
    saved = await client.put(
        "/api/v1/users/me/billing-profile",
        json={
            "company_name": "Jankowska Logistyka",
            "tax_id": "677-235-49-13",
            "street": "ul. Puławska 145",
            "postal_code": "02-715",
            "city": "Warszawa",
        },
        headers=bearer(setup.client_token),
    )
    assert saved.status_code == status.HTTP_200_OK
    repair = await accepted_repair(client, db_session, setup)
    await finish_repair(client, setup, repair.order_id)

    profile = await db_session.get(BillingProfile, setup.client_user.id)
    assert profile is not None
    profile.city = "Kraków"
    await db_session.commit()
    invoice = (
        await client.get(
            f"/api/v1/orders/{repair.order_id}/invoice",
            headers=bearer(setup.client_token),
        )
    ).json()

    assert invoice["buyer"] == {
        "name": "Jankowska Logistyka",
        "tax_id": "6772354913",
        "street": "ul. Puławska 145",
        "postal_code": "02-715",
        "city": "Warszawa",
    }


async def test_managers_can_issue_earlier_but_only_once(
    *,
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
) -> None:
    repair = await accepted_repair(client, db_session, setup)
    url = f"{setup.orders_url}/{repair.order_id}/invoice"

    as_mechanic = await client.post(url, headers=bearer(setup.mechanic_token))
    issued = await client.post(url, headers=bearer(setup.manager_token))
    again = await client.post(url, headers=bearer(setup.manager_token))
    await finish_repair(client, setup, repair.order_id)
    listed = await client.get(
        f"/api/v1/workshops/{setup.workshop.id}/invoices",
        headers=bearer(setup.manager_token),
    )

    assert as_mechanic.status_code == status.HTTP_403_FORBIDDEN
    assert issued.status_code == status.HTTP_201_CREATED
    assert issued.json()["issued_by"]["id"] == str(setup.manager.id)
    assert again.json()["error"]["code"] == "INVOICE_ALREADY_ISSUED"
    assert listed.json()["total"] == 1


async def test_invoices_wait_until_the_repair_starts(
    *,
    client: AsyncClient,
    setup: OrderSetup,
) -> None:
    order_id = await check_in(client, setup, setup.appointment)

    response = await client.post(
        f"{setup.orders_url}/{order_id}/invoice",
        headers=bearer(setup.manager_token),
    )

    assert response.json()["error"]["code"] == "INVOICE_NOT_ALLOWED"


async def test_manager_records_a_payment_once(
    *,
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
    task_queue: FakeTaskQueue,
) -> None:
    repair = await accepted_repair(client, db_session, setup)
    await finish_repair(client, setup, repair.order_id)
    invoice_id = (
        await client.get(
            f"/api/v1/orders/{repair.order_id}/invoice",
            headers=bearer(setup.client_token),
        )
    ).json()["id"]
    url = f"/api/v1/workshops/{setup.workshop.id}/invoices/{invoice_id}/payment"

    as_mechanic = await client.post(
        url,
        json={"method": "CASH"},
        headers=bearer(setup.mechanic_token),
    )
    paid = await client.post(
        url,
        json={"method": "CARD", "note": "Terminal nr 2"},
        headers=bearer(setup.manager_token),
    )
    again = await client.post(url, json={"method": "CASH"}, headers=bearer(setup.manager_token))

    assert as_mechanic.status_code == status.HTTP_403_FORBIDDEN
    assert paid.status_code == status.HTTP_200_OK
    body = paid.json()
    assert body["status"] == "PAID"
    assert body["payment_method"] == "CARD"
    assert body["payment_note"] == "Terminal nr 2"
    assert body["payment_recorded_by"]["id"] == str(setup.manager.id)
    assert body["paid_at"] is not None
    assert again.json()["error"]["code"] == "INVOICE_ALREADY_PAID"
    paid_emails = [job for job in task_queue.emails if job.template is EmailTemplate.INVOICE_PAID]
    assert [job.recipient for job in paid_emails] == [setup.client_user.email]

    unpaid = await client.get(
        f"/api/v1/workshops/{setup.workshop.id}/invoices",
        params={"status": "ISSUED"},
        headers=bearer(setup.manager_token),
    )
    assert unpaid.json()["total"] == 0


async def test_pdf_link_waits_for_the_document(
    *,
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
    task_queue: FakeTaskQueue,
) -> None:
    repair = await accepted_repair(client, db_session, setup)
    await finish_repair(client, setup, repair.order_id)
    task_queue.invoices.clear()

    response = await client.get(
        f"/api/v1/orders/{repair.order_id}/invoice/pdf",
        headers=bearer(setup.client_token),
    )

    assert response.status_code == status.HTTP_409_CONFLICT
    assert response.json()["error"]["code"] == "INVOICE_PDF_NOT_READY"
    assert len(task_queue.invoices) == 1


async def test_search_and_privacy_of_invoices(
    *,
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
) -> None:
    repair = await accepted_repair(client, db_session, setup)
    await finish_repair(client, setup, repair.order_id)
    stranger = await create_user(db_session, email="ktos.inny@example.com")
    stranger_token = await login(client, stranger.email)
    invoices_url = f"/api/v1/workshops/{setup.workshop.id}/invoices"

    by_number = await client.get(
        invoices_url,
        params={"search": "0001"},
        headers=bearer(setup.mechanic_token),
    )
    by_buyer = await client.get(
        invoices_url,
        params={"search": "nieznany"},
        headers=bearer(setup.mechanic_token),
    )
    as_stranger = await client.get(
        f"/api/v1/orders/{repair.order_id}/invoice",
        headers=bearer(stranger_token),
    )
    as_client_on_staff_list = await client.get(
        invoices_url,
        headers=bearer(setup.client_token),
    )

    assert by_number.json()["items"][0]["number"] == expected_number(1)
    assert by_number.json()["items"][0]["buyer_name"] == setup.client_user.full_name
    assert by_buyer.json()["total"] == 0
    assert as_stranger.status_code == status.HTTP_404_NOT_FOUND
    assert as_client_on_staff_list.status_code == status.HTTP_403_FORBIDDEN


async def test_billing_profile_lifecycle(client: AsyncClient, setup: OrderSetup) -> None:
    url = "/api/v1/users/me/billing-profile"
    headers = bearer(setup.client_token)
    address = {"street": "ul. Długa 5", "postal_code": "31-147", "city": "Kraków"}

    missing = await client.get(url, headers=headers)
    company_without_tax_id = await client.put(
        url,
        json={**address, "company_name": "Firma"},
        headers=headers,
    )
    wrong_tax_id = await client.put(
        url,
        json={**address, "company_name": "Firma", "tax_id": "1234567890"},
        headers=headers,
    )
    saved = await client.put(url, json=address, headers=headers)
    loaded = await client.get(url, headers=headers)
    deleted = await client.delete(url, headers=headers)
    gone = await client.get(url, headers=headers)

    assert missing.status_code == status.HTTP_404_NOT_FOUND
    assert company_without_tax_id.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT
    assert wrong_tax_id.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT
    assert saved.status_code == status.HTTP_200_OK
    assert loaded.json() == {**address, "company_name": None, "tax_id": None}
    assert deleted.status_code == status.HTTP_204_NO_CONTENT
    assert gone.status_code == status.HTTP_404_NOT_FOUND
