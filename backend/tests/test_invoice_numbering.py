import asyncio
from collections.abc import AsyncIterator
from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.models.invoice import InvoiceItem
from app.models.workshop import Workshop
from app.repositories.invoice_repository import InvoiceRepository
from app.services.invoice_issuer import format_invoice_number
from app.services.invoice_notifications import format_money, format_quantity
from app.services.invoice_pricing import invoice_totals, vat_summary
from tests.concurrency import run_concurrently
from tests.factories import create_workshop

CLEANUP_STATEMENT = text("TRUNCATE users, workshops RESTART IDENTITY CASCADE")
HOLD_LOCK_SECONDS = 0.2
NO_BREAK_SPACE = chr(0x00A0)


def item(net: str, vat: str, rate: str) -> InvoiceItem:
    return InvoiceItem(
        net_amount=Decimal(net),
        vat_amount=Decimal(vat),
        vat_rate=Decimal(rate),
    )


def test_formats_numbers_amounts_and_quantities() -> None:
    assert format_invoice_number(date(2026, 3, 9), 7) == "FV/2026/03/0007"
    assert format_money(Decimal("1234567.5")) == f"1{NO_BREAK_SPACE}234{NO_BREAK_SPACE}567,50"
    assert format_quantity(Decimal("2.00")) == "2"
    assert format_quantity(Decimal("1.50")) == "1,50"


def test_summarises_vat_per_rate() -> None:
    items = [
        item("100.00", "23.00", "23.00"),
        item("50.00", "4.00", "8.00"),
        item("10.00", "2.30", "23"),
    ]

    summary = vat_summary(items)
    totals = invoice_totals(items)

    assert [(row.vat_rate, row.net_amount, row.vat_amount) for row in summary] == [
        (Decimal(23), Decimal("110.00"), Decimal("25.30")),
        (Decimal(8), Decimal("50.00"), Decimal("4.00")),
    ]
    assert (totals.net, totals.vat, totals.gross) == (
        Decimal("160.00"),
        Decimal("29.30"),
        Decimal("189.30"),
    )


@pytest.fixture
async def committed_workshop(engine: AsyncEngine) -> AsyncIterator[Workshop]:
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with factory() as session:
        workshop = await create_workshop(session, name="Serwis Numeracja")
    yield workshop
    async with engine.begin() as connection:
        await connection.execute(CLEANUP_STATEMENT)


async def take_number(
    session_factory: async_sessionmaker[AsyncSession],
    workshop: Workshop,
    month: int,
) -> int:
    async with session_factory() as session:
        number = await InvoiceRepository(session).next_number(workshop.id, 2026, month)
        await asyncio.sleep(HOLD_LOCK_SECONDS)
        await session.commit()
        return number


async def test_numbers_are_unique_per_month_even_in_parallel(
    engine: AsyncEngine,
    committed_workshop: Workshop,
) -> None:
    factory = async_sessionmaker(engine, expire_on_commit=False)

    november = await run_concurrently(
        take_number(factory, committed_workshop, 11),
        take_number(factory, committed_workshop, 11),
        take_number(factory, committed_workshop, 11),
    )
    december = await take_number(factory, committed_workshop, 12)

    assert sorted(november) == [1, 2, 3]
    assert december == 1


async def test_numbers_of_rolled_back_invoices_are_reused(
    engine: AsyncEngine,
    committed_workshop: Workshop,
) -> None:
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with factory() as session:
        await InvoiceRepository(session).next_number(committed_workshop.id, 2026, 10)
        await session.rollback()

    assert await take_number(factory, committed_workshop, 10) == 1
