import uuid
from collections.abc import Sequence
from dataclasses import dataclass

from sqlalchemy import ColumnElement, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute, joinedload

from app.models.inventory import Part, StockMovement
from app.repositories.query_helpers import LIKE_ESCAPE_CHARACTER, contains_pattern, fetch_page
from app.schemas.inventory import PartSortField
from app.schemas.pagination import PageParams, SortOrder

SORT_COLUMNS: dict[PartSortField, InstrumentedAttribute[object]] = {
    PartSortField.NAME: Part.name,
    PartSortField.SKU: Part.sku,
    PartSortField.QUANTITY: Part.quantity,
}


@dataclass(frozen=True)
class PartFilters:
    search: str | None = None
    below_minimum: bool = False
    include_inactive: bool = False


@dataclass(frozen=True)
class PartSorting:
    field: PartSortField = PartSortField.NAME
    order: SortOrder = SortOrder.ASC


class PartRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    def add(self, part: Part) -> None:
        self._session.add(part)

    def add_movement(self, movement: StockMovement) -> None:
        self._session.add(movement)

    async def get(self, workshop_id: uuid.UUID, part_id: uuid.UUID) -> Part | None:
        result = await self._session.execute(
            select(Part).where(Part.workshop_id == workshop_id, Part.id == part_id)
        )
        return result.scalar_one_or_none()

    async def get_many(self, workshop_id: uuid.UUID, part_ids: Sequence[uuid.UUID]) -> list[Part]:
        if not part_ids:
            return []
        result = await self._session.execute(
            select(Part).where(Part.workshop_id == workshop_id, Part.id.in_(part_ids))
        )
        return list(result.scalars().all())

    async def lock(self, workshop_id: uuid.UUID, part_id: uuid.UUID) -> Part | None:
        result = await self._session.execute(
            select(Part)
            .where(Part.workshop_id == workshop_id, Part.id == part_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return result.scalar_one_or_none()

    async def lock_many_in_order(self, part_ids: Sequence[uuid.UUID]) -> list[Part]:
        if not part_ids:
            return []
        result = await self._session.execute(
            select(Part)
            .where(Part.id.in_(part_ids))
            .order_by(Part.id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return list(result.scalars().all())

    async def sku_taken(
        self,
        workshop_id: uuid.UUID,
        sku: str,
        *,
        excluded_id: uuid.UUID | None = None,
    ) -> bool:
        query = select(Part.id).where(Part.workshop_id == workshop_id, Part.sku == sku)
        if excluded_id is not None:
            query = query.where(Part.id != excluded_id)
        return await self._session.scalar(query) is not None

    async def get_by_sku(self, workshop_id: uuid.UUID, sku: str) -> Part | None:
        result = await self._session.execute(
            select(Part).where(Part.workshop_id == workshop_id, Part.sku == sku)
        )
        return result.scalar_one_or_none()

    async def search(
        self,
        workshop_id: uuid.UUID,
        filters: PartFilters,
        sorting: PartSorting,
        page: PageParams,
    ) -> tuple[Sequence[Part], int]:
        conditions: list[ColumnElement[bool]] = [Part.workshop_id == workshop_id]
        if not filters.include_inactive:
            conditions.append(Part.is_active.is_(True))
        if filters.below_minimum:
            conditions.append(Part.quantity < Part.min_quantity)
        if filters.search:
            pattern = contains_pattern(filters.search)
            conditions.append(
                or_(
                    Part.name.ilike(pattern, escape=LIKE_ESCAPE_CHARACTER),
                    Part.sku.ilike(pattern, escape=LIKE_ESCAPE_CHARACTER),
                )
            )
        column = SORT_COLUMNS[sorting.field]
        order = column.asc() if sorting.order is SortOrder.ASC else column.desc()
        return await fetch_page(
            self._session, select(Part), conditions, [order, Part.id.asc()], page
        )

    async def list_movements(
        self,
        part_id: uuid.UUID,
        page: PageParams,
    ) -> tuple[Sequence[StockMovement], int]:
        return await fetch_page(
            self._session,
            select(StockMovement).options(joinedload(StockMovement.created_by)),
            [StockMovement.part_id == part_id],
            [StockMovement.created_at.desc(), StockMovement.id.desc()],
            page,
        )
