import uuid
from datetime import timedelta

import pytest
from fastapi import status
from httpx import AsyncClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.email import EmailRenderer, EmailTemplate
from app.models.invoice import Invoice
from app.repositories.invoice_repository import InvoiceRepository
from app.services.invoice_delivery import InvoiceDelivery
from app.services.invoice_document import InvoiceDocumentRenderer
from tests.factories import bearer
from tests.fakes import FakeEmailSender, FakeObjectStorage
from tests.invoice_helpers import accepted_repair, finish_repair
from tests.order_helpers import OrderSetup, build_order_setup

REMINDER_AFTER = timedelta(days=3)


@pytest.fixture
async def setup(client: AsyncClient, db_session: AsyncSession) -> OrderSetup:
    return await build_order_setup(client, db_session)


@pytest.fixture
def email_sender() -> FakeEmailSender:
    return FakeEmailSender()


@pytest.fixture
def delivery(
    db_session: AsyncSession,
    storage: FakeObjectStorage,
    email_sender: FakeEmailSender,
) -> InvoiceDelivery:
    session_factory = async_sessionmaker(
        bind=db_session.bind,
        expire_on_commit=False,
        join_transaction_mode="create_savepoint",
    )
    return InvoiceDelivery(
        session_factory=session_factory,
        storage=storage,
        documents=InvoiceDocumentRenderer(),
        email_renderer=EmailRenderer(),
        email_sender=email_sender,
        reminder_after=REMINDER_AFTER,
    )


async def issued_invoice(
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
) -> tuple[str, uuid.UUID]:
    repair = await accepted_repair(client, db_session, setup)
    await finish_repair(client, setup, repair.order_id)
    invoice = await client.get(
        f"/api/v1/orders/{repair.order_id}/invoice",
        headers=bearer(setup.client_token),
    )
    return repair.order_id, uuid.UUID(invoice.json()["id"])


async def load(db_session: AsyncSession, invoice_id: uuid.UUID) -> Invoice:
    invoice = await InvoiceRepository(db_session).get_detailed(invoice_id)
    assert invoice is not None
    return invoice


async def test_renders_the_pdf_and_emails_it_once(
    *,
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
    storage: FakeObjectStorage,
    email_sender: FakeEmailSender,
    delivery: InvoiceDelivery,
) -> None:
    order_id, invoice_id = await issued_invoice(client, db_session, setup)

    assert await delivery.render(invoice_id) is True
    assert await delivery.render(invoice_id) is True

    invoice = await load(db_session, invoice_id)
    stored = storage.files[invoice.pdf_key]
    assert stored.content_type == "application/pdf"
    assert stored.data.startswith(b"%PDF")
    assert invoice.pdf_rendered_at is not None
    assert invoice.issued_email_sent_at is not None
    assert len(email_sender.sent) == 1
    email = email_sender.sent[0]
    assert email.recipient == setup.client_user.email
    assert invoice.number in email.email.subject
    assert "742,92 zł" in email.email.text_body
    assert [attachment.file_name for attachment in email.attachments] == [invoice.pdf_file_name]
    assert email.attachments[0].data == stored.data

    link = await client.get(
        f"/api/v1/orders/{order_id}/invoice/pdf",
        headers=bearer(setup.client_token),
    )
    assert link.status_code == status.HTTP_200_OK
    assert invoice.pdf_key in link.json()["url"]
    assert link.json()["file_name"] == invoice.pdf_file_name


async def test_invoice_document_shows_parties_items_and_totals(
    *,
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
) -> None:
    _, invoice_id = await issued_invoice(client, db_session, setup)
    invoice = await load(db_session, invoice_id)

    html = InvoiceDocumentRenderer().render_html(invoice)

    assert invoice.number in html
    assert "Faktura VAT nr" in html
    assert setup.workshop.name in html
    assert setup.client_user.full_name in html
    assert "Klocki hamulcowe przód" in html
    assert "usł." in html
    assert "1,5" in html
    assert "742,92&nbsp;zł" in html
    assert "Do zapłaty" in html
    assert "przy odbiorze w warsztacie" in html


async def test_reminds_unpaid_invoices_once(
    *,
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
    email_sender: FakeEmailSender,
    delivery: InvoiceDelivery,
) -> None:
    _, invoice_id = await issued_invoice(client, db_session, setup)

    assert await delivery.send_reminders() == 0

    await db_session.execute(
        update(Invoice)
        .where(Invoice.id == invoice_id)
        .values(
            issue_date=Invoice.issue_date - REMINDER_AFTER,
            due_date=Invoice.due_date - REMINDER_AFTER,
        )
    )
    await db_session.commit()

    assert await delivery.send_reminders() == 1
    assert await delivery.send_reminders() == 0
    templates = [email.email.subject for email in email_sender.sent]
    assert len(templates) == 1
    assert templates[0].startswith("Przypomnienie o płatności")


async def test_paid_invoices_are_not_reminded(
    *,
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
    delivery: InvoiceDelivery,
) -> None:
    _, invoice_id = await issued_invoice(client, db_session, setup)
    await client.post(
        f"/api/v1/workshops/{setup.workshop.id}/invoices/{invoice_id}/payment",
        json={"method": "CASH"},
        headers=bearer(setup.manager_token),
    )
    await db_session.execute(
        update(Invoice)
        .where(Invoice.id == invoice_id)
        .values(issue_date=Invoice.issue_date - timedelta(days=10))
    )
    await db_session.commit()

    assert await delivery.send_reminders() == 0


def test_email_templates_render_for_invoices() -> None:
    context = {
        "full_name": "Ewa Grabowska",
        "invoice_number": "FV/2026/11/0001",
        "workshop_name": "Garaż pod Wawelem",
        "workshop_phone": "+48 12 345 67 89",
        "total_gross": "742,92",
        "issue_date": "30.11.2026",
        "due_date": "07.12.2026",
    }
    renderer = EmailRenderer()

    for template in (
        EmailTemplate.INVOICE_ISSUED,
        EmailTemplate.INVOICE_PAID,
        EmailTemplate.INVOICE_REMINDER,
    ):
        email = renderer.render(template, context)
        assert "FV/2026/11/0001" in email.subject
        assert "742,92 zł" in email.text_body
        assert "742,92&nbsp;zł" in email.html_body
