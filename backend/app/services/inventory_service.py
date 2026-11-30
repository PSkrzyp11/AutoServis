import uuid
from collections.abc import Sequence
from decimal import Decimal

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, ErrorCode, NotFoundError
from app.core.logging import get_logger
from app.models.enums import StockMovementReason, UserRole
from app.models.inventory import Part, StockMovement
from app.models.user import User
from app.models.workshop import Workshop
from app.repositories.inventory_repository import PartFilters, PartRepository, PartSorting
from app.repositories.workshop_repository import WorkshopRepository
from app.schemas.inventory import PartCreate, PartUpdate, StockMovementCreate
from app.schemas.pagination import PageParams
from app.services.notification_service import NotificationService
from app.services.outbox import Outbox
from app.services.updates import apply_changes

logger = get_logger()


def part_not_found() -> NotFoundError:
    return NotFoundError("Part not found")


def sku_taken_error() -> ConflictError:
    return ConflictError(ErrorCode.PART_SKU_TAKEN, "A part with this SKU already exists")


def crossed_minimum(part: Part, quantity_before: Decimal) -> bool:
    return quantity_before >= part.min_quantity > part.quantity


class InventoryService:
    def __init__(self, session: AsyncSession, outbox: Outbox) -> None:
        self._session = session
        self._outbox = outbox
        self._parts = PartRepository(session)
        self._workshops = WorkshopRepository(session)
        self._notifications = NotificationService(session, outbox)

    async def search(
        self,
        workshop: Workshop,
        filters: PartFilters,
        sorting: PartSorting,
        page: PageParams,
    ) -> tuple[Sequence[Part], int]:
        return await self._parts.search(workshop.id, filters, sorting, page)

    async def get(self, workshop: Workshop, part_id: uuid.UUID) -> Part:
        part = await self._parts.get(workshop.id, part_id)
        if part is None:
            raise part_not_found()
        return part

    async def create(self, workshop: Workshop, actor: User, data: PartCreate) -> Part:
        if await self._parts.sku_taken(workshop.id, data.sku):
            raise sku_taken_error()
        part = Part(
            id=uuid.uuid4(),
            workshop_id=workshop.id,
            sku=data.sku,
            name=data.name,
            unit=data.unit,
            unit_price_net=data.unit_price_net,
            vat_rate=data.vat_rate,
            min_quantity=data.min_quantity,
            quantity=Decimal(0),
            is_active=True,
        )
        self._parts.add(part)
        if data.initial_quantity > 0:
            await self.apply_delta(
                workshop,
                part,
                data.initial_quantity,
                StockMovementReason.DELIVERY,
                actor,
            )
        await self._commit()
        logger.info("part_created", workshop_id=str(workshop.id), part_id=str(part.id))
        return part

    async def update(self, workshop: Workshop, part_id: uuid.UUID, data: PartUpdate) -> Part:
        part = await self.get(workshop, part_id)
        if data.sku is not None and await self._parts.sku_taken(
            workshop.id,
            data.sku,
            excluded_id=part.id,
        ):
            raise sku_taken_error()
        changes = apply_changes(part, data)
        await self._session.commit()
        logger.info("part_updated", part_id=str(part.id), fields=sorted(changes))
        return part

    async def record_movement(
        self,
        workshop: Workshop,
        actor: User,
        part_id: uuid.UUID,
        data: StockMovementCreate,
    ) -> Part:
        part = await self._parts.lock(workshop.id, part_id)
        if part is None:
            raise part_not_found()
        await self.apply_delta(
            workshop,
            part,
            data.delta,
            StockMovementReason(data.reason.value),
            actor,
            note=data.note,
        )
        await self._commit()
        return part

    async def list_movements(
        self,
        workshop: Workshop,
        part_id: uuid.UUID,
        page: PageParams,
    ) -> tuple[Sequence[StockMovement], int]:
        part = await self.get(workshop, part_id)
        return await self._parts.list_movements(part.id, page)

    async def lock_parts(self, part_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, Part]:
        parts = await self._parts.lock_many_in_order(sorted(set(part_ids)))
        return {part.id: part for part in parts}

    async def apply_delta(
        self,
        workshop: Workshop,
        part: Part,
        delta: Decimal,
        reason: StockMovementReason,
        actor: User,
        *,
        order_id: uuid.UUID | None = None,
        estimate_id: uuid.UUID | None = None,
        note: str | None = None,
    ) -> StockMovement:
        quantity_before = part.quantity
        part.quantity = quantity_before + delta
        movement = StockMovement(
            part_id=part.id,
            order_id=order_id,
            estimate_id=estimate_id,
            reason=reason,
            delta=delta,
            quantity_after=part.quantity,
            note=note,
            created_by_id=actor.id,
        )
        self._parts.add_movement(movement)
        if crossed_minimum(part, quantity_before):
            self._notifications.stage_low_stock(workshop, part, await self._managers(workshop))
        logger.info(
            "stock_changed",
            part_id=str(part.id),
            reason=reason.value,
            delta=str(delta),
            quantity_after=str(part.quantity),
        )
        return movement

    async def _managers(self, workshop: Workshop) -> list[User]:
        members = await self._workshops.list_members(workshop.id)
        return [user for user, _ in members if user.role is UserRole.MANAGER and user.is_active]

    async def _commit(self) -> None:
        await self._session.commit()
        await self._outbox.flush()
