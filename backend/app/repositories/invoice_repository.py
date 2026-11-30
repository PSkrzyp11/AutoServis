import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, datetime

from sqlalchemy import ColumnElement, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload

from app.models.enums import InvoiceStatus
from app.models.invoice import BillingProfile, Invoice, InvoiceCounter
from app.repositories.query_helpers import fetch_page
from app.schemas.pagination import PageParams

FIRST_NUMBER = 1


@dataclass(frozen=True)
class InvoiceFilters:
    status: InvoiceStatus | None = None
    search: str | None = None


class InvoiceRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    def add(self, invoice: Invoice) -> None:
        self._session.add(invoice)

    async def next_number(self, workshop_id: uuid.UUID, year: int, month: int) -> int:
        statement = insert(InvoiceCounter).values(
            workshop_id=workshop_id,
            year=year,
            month=month,
            last_number=FIRST_NUMBER,
        )
        number = await self._session.scalar(
            statement.on_conflict_do_update(
                index_elements=[
                    InvoiceCounter.workshop_id,
                    InvoiceCounter.year,
                    InvoiceCounter.month,
                ],
                set_={"last_number": InvoiceCounter.last_number + 1},
            ).returning(InvoiceCounter.last_number)
        )
        if number is None:
            message = "Invoice counter did not return a number"
            raise RuntimeError(message)
        return int(number)

    async def get_detailed(self, invoice_id: uuid.UUID) -> Invoice | None:
        result = await self._session.execute(
            select(Invoice)
            .options(
                selectinload(Invoice.items),
                joinedload(Invoice.issued_by),
                joinedload(Invoice.payment_recorded_by),
            )
            .where(Invoice.id == invoice_id)
            .execution_options(populate_existing=True)
        )
        return result.unique().scalar_one_or_none()

    async def get_id_for_order(self, order_id: uuid.UUID) -> uuid.UUID | None:
        return await self._session.scalar(select(Invoice.id).where(Invoice.order_id == order_id))

    async def lock(self, workshop_id: uuid.UUID, invoice_id: uuid.UUID) -> Invoice | None:
        result = await self._session.execute(
            select(Invoice)
            .where(Invoice.id == invoice_id, Invoice.workshop_id == workshop_id)
            .with_for_update()
        )
        return result.scalar_one_or_none()

    async def search(
        self,
        workshop_id: uuid.UUID,
        filters: InvoiceFilters,
        page: PageParams,
    ) -> tuple[Sequence[Invoice], int]:
        conditions: list[ColumnElement[bool]] = [Invoice.workshop_id == workshop_id]
        if filters.status is not None:
            conditions.append(Invoice.status == filters.status)
        if filters.search:
            pattern = f"%{filters.search}%"
            conditions.append(or_(Invoice.number.ilike(pattern), Invoice.buyer_name.ilike(pattern)))
        return await fetch_page(
            self._session,
            select(Invoice),
            conditions,
            [Invoice.issue_date.desc(), Invoice.number.desc()],
            page,
        )

    async def claim_reminders(self, issued_on_or_before: date, now: datetime) -> list[uuid.UUID]:
        result = await self._session.execute(
            update(Invoice)
            .where(
                Invoice.status == InvoiceStatus.ISSUED,
                Invoice.issue_date <= issued_on_or_before,
                Invoice.reminder_sent_at.is_(None),
            )
            .values(reminder_sent_at=now)
            .returning(Invoice.id)
        )
        return list(result.scalars().all())

    async def get_billing_profile(self, user_id: uuid.UUID) -> BillingProfile | None:
        return await self._session.get(BillingProfile, user_id)

    def add_billing_profile(self, profile: BillingProfile) -> None:
        self._session.add(profile)

    async def delete_billing_profile(self, profile: BillingProfile) -> None:
        await self._session.delete(profile)
