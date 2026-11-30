import uuid
from collections.abc import Sequence

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload
from sqlalchemy.orm.interfaces import LoaderOption

from app.models.enums import EstimateStatus
from app.models.estimate import Estimate, EstimateItem

DETAIL_OPTIONS: tuple[LoaderOption, ...] = (
    selectinload(Estimate.items).joinedload(EstimateItem.part),
    joinedload(Estimate.created_by),
    joinedload(Estimate.decided_by),
)


class EstimateRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    def add(self, estimate: Estimate) -> None:
        self._session.add(estimate)

    def add_items(self, items: Sequence[EstimateItem]) -> None:
        self._session.add_all(items)

    async def delete_items(self, estimate_id: uuid.UUID) -> None:
        await self._session.execute(
            delete(EstimateItem).where(EstimateItem.estimate_id == estimate_id)
        )

    async def get_detailed(self, estimate_id: uuid.UUID) -> Estimate | None:
        result = await self._session.execute(
            select(Estimate)
            .options(*DETAIL_OPTIONS)
            .where(Estimate.id == estimate_id)
            .execution_options(populate_existing=True)
        )
        return result.unique().scalar_one_or_none()

    async def lock(self, order_id: uuid.UUID, estimate_id: uuid.UUID) -> Estimate | None:
        result = await self._session.execute(
            select(Estimate)
            .where(Estimate.id == estimate_id, Estimate.order_id == order_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return result.scalar_one_or_none()

    async def list_for_order(
        self,
        order_id: uuid.UUID,
        *,
        include_drafts: bool,
    ) -> Sequence[Estimate]:
        query = select(Estimate).options(*DETAIL_OPTIONS).where(Estimate.order_id == order_id)
        if not include_drafts:
            query = query.where(Estimate.status != EstimateStatus.DRAFT)
        result = await self._session.execute(query.order_by(Estimate.version.desc()))
        return result.unique().scalars().all()

    async def has_open(self, order_id: uuid.UUID) -> bool:
        count = await self._session.scalar(
            select(func.count())
            .select_from(Estimate)
            .where(
                Estimate.order_id == order_id,
                Estimate.status.in_([EstimateStatus.DRAFT, EstimateStatus.SENT]),
            )
        )
        return bool(count)

    async def next_version(self, order_id: uuid.UUID) -> int:
        latest = await self._session.scalar(
            select(func.max(Estimate.version)).where(Estimate.order_id == order_id)
        )
        return (latest or 0) + 1

    async def latest_rejected(self, order_id: uuid.UUID) -> Estimate | None:
        result = await self._session.execute(
            select(Estimate)
            .options(selectinload(Estimate.items))
            .where(Estimate.order_id == order_id, Estimate.status == EstimateStatus.REJECTED)
            .order_by(Estimate.version.desc())
            .limit(1)
        )
        return result.scalar_one_or_none()

    async def latest_accepted(self, order_id: uuid.UUID) -> Estimate | None:
        result = await self._session.execute(
            select(Estimate)
            .options(selectinload(Estimate.items))
            .where(Estimate.order_id == order_id, Estimate.status == EstimateStatus.ACCEPTED)
            .order_by(Estimate.version.desc())
            .limit(1)
        )
        return result.scalar_one_or_none()
