import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from decimal import Decimal

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import ConflictError, ErrorCode, NotFoundError
from app.core.logging import get_logger
from app.core.time import utc_now
from app.models.enums import (
    EstimateDecision,
    EstimateItemType,
    EstimateStatus,
    OrderStatus,
    QuantityUnit,
    StockMovementReason,
    UserRole,
)
from app.models.estimate import Estimate, EstimateItem
from app.models.service_order import ServiceOrder
from app.models.user import User
from app.models.workshop import Workshop
from app.repositories.estimate_repository import EstimateRepository
from app.repositories.inventory_repository import PartRepository
from app.repositories.workshop_repository import WorkshopRepository
from app.schemas.estimate import (
    EstimateDecisionOnBehalf,
    EstimateItemInput,
    EstimateLaborItemInput,
    EstimatePartItemInput,
)
from app.services.estimate_pricing import PricedLine, estimate_totals, line_amounts
from app.services.inventory_service import InventoryService
from app.services.notification_service import NotificationService
from app.services.order_service import OrderService
from app.services.order_workflow import ESTIMATE_DRAFT_STATUSES
from app.services.outbox import Outbox

DEFAULT_LABOR_VAT_RATE = Decimal(23)

logger = get_logger()


@dataclass(frozen=True)
class ItemDraft:
    type: EstimateItemType
    part_id: uuid.UUID | None
    name: str
    quantity: Decimal
    unit: QuantityUnit
    unit_price_net: Decimal
    vat_rate: Decimal


def estimate_not_found() -> NotFoundError:
    return NotFoundError("Estimate not found")


def not_pending_error() -> ConflictError:
    return ConflictError(
        ErrorCode.ESTIMATE_NOT_PENDING,
        "The estimate is no longer waiting for a decision",
    )


class EstimateService:
    def __init__(self, session: AsyncSession, settings: Settings, outbox: Outbox) -> None:
        self._session = session
        self._estimates = EstimateRepository(session)
        self._parts = PartRepository(session)
        self._workshops = WorkshopRepository(session)
        self._orders = OrderService(session, settings, outbox)
        self._inventory = InventoryService(session, outbox)
        self._notifications = NotificationService(session, outbox)

    async def list_for_staff(self, workshop: Workshop, order_id: uuid.UUID) -> Sequence[Estimate]:
        order = await self._orders.get_for_staff(workshop, order_id)
        return await self._estimates.list_for_order(order.id, include_drafts=True)

    async def list_for_client(self, client: User, order_id: uuid.UUID) -> Sequence[Estimate]:
        order = await self._orders.get_for_client(client, order_id)
        return await self._estimates.list_for_order(order.id, include_drafts=False)

    async def create_draft(self, workshop: Workshop, actor: User, order_id: uuid.UUID) -> Estimate:
        order = await self._orders.lock_for_staff(workshop, order_id)
        self._orders.ensure_can_operate(order, actor)
        self._ensure_draftable(order)
        if await self._estimates.has_open(order.id):
            raise ConflictError(
                ErrorCode.ESTIMATE_ALREADY_OPEN,
                "The order already has an estimate in progress",
            )
        estimate = Estimate(
            id=uuid.uuid4(),
            order_id=order.id,
            version=await self._estimates.next_version(order.id),
            status=EstimateStatus.DRAFT,
            created_by_id=actor.id,
        )
        self._estimates.add(estimate)
        rejected = await self._estimates.latest_rejected(order.id)
        drafts = self._copy_items(rejected) if rejected else []
        self._store_items(estimate, drafts)
        await self._session.commit()
        logger.info("estimate_created", order_id=str(order.id), version=estimate.version)
        return await self._get_detailed(estimate.id)

    async def replace_items(
        self,
        workshop: Workshop,
        actor: User,
        order_id: uuid.UUID,
        estimate_id: uuid.UUID,
        items: Sequence[EstimateItemInput],
    ) -> Estimate:
        order = await self._orders.lock_for_staff(workshop, order_id)
        self._orders.ensure_can_operate(order, actor)
        estimate = await self._lock_estimate(order, estimate_id)
        if estimate.status is not EstimateStatus.DRAFT:
            raise ConflictError(
                ErrorCode.ESTIMATE_NOT_EDITABLE,
                "Only draft estimates can be edited",
            )
        drafts = await self._prepare_items(workshop, items)
        await self._estimates.delete_items(estimate.id)
        self._store_items(estimate, drafts)
        await self._session.commit()
        return await self._get_detailed(estimate.id)

    async def send(
        self,
        workshop: Workshop,
        actor: User,
        order_id: uuid.UUID,
        estimate_id: uuid.UUID,
    ) -> Estimate:
        order = await self._orders.lock_for_staff(workshop, order_id)
        self._orders.ensure_can_operate(order, actor)
        estimate = await self._lock_estimate(order, estimate_id)
        if estimate.status is not EstimateStatus.DRAFT:
            raise ConflictError(ErrorCode.ESTIMATE_NOT_EDITABLE, "The estimate was already sent")
        if not (await self._get_detailed(estimate.id)).items:
            raise ConflictError(ErrorCode.ESTIMATE_EMPTY, "Add at least one item before sending")
        if not order.diagnosis:
            raise ConflictError(
                ErrorCode.DIAGNOSIS_REQUIRED,
                "Describe the diagnosis before asking the client for approval",
            )
        estimate.status = EstimateStatus.SENT
        estimate.sent_at = utc_now()
        if order.mechanic_id is None and actor.role is UserRole.MECHANIC:
            order.mechanic_id = actor.id
        detailed = await self._orders.stage_transition(
            order,
            OrderStatus.WAITING_FOR_APPROVAL,
            actor,
        )
        await self._orders.commit_and_announce(detailed)
        logger.info("estimate_sent", order_id=str(order.id), version=estimate.version)
        return await self._get_detailed(estimate.id)

    async def decide_by_client(
        self,
        client: User,
        order_id: uuid.UUID,
        estimate_id: uuid.UUID,
        decision: EstimateDecision,
        reason: str | None = None,
    ) -> Estimate:
        order = await self._orders.lock_for_client(client, order_id)
        estimate = await self._lock_estimate(order, estimate_id)
        workshop = await self._get_workshop(order.workshop_id)
        return await self._decide(
            workshop,
            order,
            estimate,
            decision,
            client,
            note=reason,
            on_behalf=False,
        )

    async def decide_on_behalf(
        self,
        workshop: Workshop,
        actor: User,
        order_id: uuid.UUID,
        estimate_id: uuid.UUID,
        data: EstimateDecisionOnBehalf,
    ) -> Estimate:
        order = await self._orders.lock_for_staff(workshop, order_id)
        estimate = await self._lock_estimate(order, estimate_id)
        return await self._decide(
            workshop,
            order,
            estimate,
            data.decision,
            actor,
            note=data.note,
            on_behalf=True,
        )

    async def _decide(
        self,
        workshop: Workshop,
        order: ServiceOrder,
        estimate: Estimate,
        decision: EstimateDecision,
        actor: User,
        *,
        note: str | None,
        on_behalf: bool,
    ) -> Estimate:
        if (
            estimate.status is not EstimateStatus.SENT
            or order.status is not OrderStatus.WAITING_FOR_APPROVAL
        ):
            raise not_pending_error()
        items = (await self._get_detailed(estimate.id)).items
        accepted = decision is EstimateDecision.ACCEPT
        estimate.status = EstimateStatus.ACCEPTED if accepted else EstimateStatus.REJECTED
        estimate.decided_at = utc_now()
        estimate.decided_by_id = actor.id
        estimate.decided_on_behalf = on_behalf
        estimate.decision_note = note

        target = OrderStatus.DIAGNOSIS
        if accepted:
            missing_parts = await self._take_parts_from_stock(
                workshop, order, estimate, items, actor
            )
            target = OrderStatus.WAITING_FOR_PARTS if missing_parts else OrderStatus.IN_PROGRESS
        detailed = await self._orders.stage_transition(order, target, actor, note)
        self._notifications.stage_estimate_decided(
            detailed,
            estimate,
            actor,
            await self._staff_to_notify(workshop, detailed, actor),
        )
        await self._orders.commit_and_announce(detailed)
        logger.info(
            "estimate_decided",
            order_id=str(order.id),
            version=estimate.version,
            accepted=accepted,
            on_behalf=on_behalf,
        )
        return await self._get_detailed(estimate.id)

    async def _take_parts_from_stock(
        self,
        workshop: Workshop,
        order: ServiceOrder,
        estimate: Estimate,
        items: Sequence[EstimateItem],
        actor: User,
    ) -> bool:
        part_ids = [item.part_id for item in items if item.part_id is not None]
        parts = await self._inventory.lock_parts(part_ids)
        missing_parts = False
        for item in items:
            part = parts.get(item.part_id) if item.part_id is not None else None
            if part is None:
                continue
            await self._inventory.apply_delta(
                workshop,
                part,
                -item.quantity,
                StockMovementReason.ESTIMATE_ACCEPTED,
                actor,
                order_id=order.id,
                estimate_id=estimate.id,
            )
            missing_parts = missing_parts or part.quantity < 0
        return missing_parts

    async def _staff_to_notify(
        self,
        workshop: Workshop,
        order: ServiceOrder,
        actor: User,
    ) -> list[uuid.UUID]:
        if order.mechanic_id is not None:
            recipients = [order.mechanic_id]
        else:
            members = await self._workshops.list_members(workshop.id)
            recipients = [user.id for user, _ in members if user.role is UserRole.MANAGER]
        return [recipient for recipient in recipients if recipient != actor.id]

    async def _prepare_items(
        self,
        workshop: Workshop,
        items: Sequence[EstimateItemInput],
    ) -> list[ItemDraft]:
        part_ids = [item.part_id for item in items if isinstance(item, EstimatePartItemInput)]
        parts = {part.id: part for part in await self._parts.get_many(workshop.id, part_ids)}
        drafts: list[ItemDraft] = []
        for item in items:
            if isinstance(item, EstimateLaborItemInput):
                drafts.append(
                    ItemDraft(
                        type=EstimateItemType.LABOR,
                        part_id=None,
                        name=item.name,
                        quantity=item.quantity,
                        unit=QuantityUnit.HOUR,
                        unit_price_net=item.unit_price_net or workshop.labor_rate_net,
                        vat_rate=item.vat_rate or DEFAULT_LABOR_VAT_RATE,
                    )
                )
                continue
            part = parts.get(item.part_id)
            if part is None or not part.is_active:
                raise ConflictError(
                    ErrorCode.PART_NOT_AVAILABLE,
                    "The part is not available in this workshop",
                )
            drafts.append(
                ItemDraft(
                    type=EstimateItemType.PART,
                    part_id=part.id,
                    name=part.name,
                    quantity=item.quantity,
                    unit=part.unit,
                    unit_price_net=(
                        item.unit_price_net
                        if item.unit_price_net is not None
                        else part.unit_price_net
                    ),
                    vat_rate=part.vat_rate,
                )
            )
        return drafts

    @staticmethod
    def _copy_items(estimate: Estimate) -> list[ItemDraft]:
        return [
            ItemDraft(
                type=item.type,
                part_id=item.part_id,
                name=item.name,
                quantity=item.quantity,
                unit=item.unit,
                unit_price_net=item.unit_price_net,
                vat_rate=item.vat_rate,
            )
            for item in estimate.items
        ]

    def _store_items(self, estimate: Estimate, drafts: Sequence[ItemDraft]) -> None:
        priced: list[PricedLine] = []
        items: list[EstimateItem] = []
        for position, draft in enumerate(drafts, start=1):
            amounts = line_amounts(draft.quantity, draft.unit_price_net, draft.vat_rate)
            priced.append(PricedLine(type=draft.type, amounts=amounts))
            items.append(
                EstimateItem(
                    estimate_id=estimate.id,
                    position=position,
                    type=draft.type,
                    part_id=draft.part_id,
                    name=draft.name,
                    quantity=draft.quantity,
                    unit=draft.unit,
                    unit_price_net=draft.unit_price_net,
                    vat_rate=draft.vat_rate,
                    net_amount=amounts.net,
                    vat_amount=amounts.vat,
                    gross_amount=amounts.gross,
                )
            )
        totals = estimate_totals(priced)
        estimate.labor_net = totals.labor_net
        estimate.parts_net = totals.parts_net
        estimate.total_net = totals.total_net
        estimate.total_vat = totals.total_vat
        estimate.total_gross = totals.total_gross
        self._estimates.add_items(items)

    async def _lock_estimate(self, order: ServiceOrder, estimate_id: uuid.UUID) -> Estimate:
        estimate = await self._estimates.lock(order.id, estimate_id)
        if estimate is None:
            raise estimate_not_found()
        return estimate

    async def _get_detailed(self, estimate_id: uuid.UUID) -> Estimate:
        estimate = await self._estimates.get_detailed(estimate_id)
        if estimate is None:
            raise estimate_not_found()
        return estimate

    async def _get_workshop(self, workshop_id: uuid.UUID) -> Workshop:
        workshop = await self._workshops.get_by_id(workshop_id)
        if workshop is None:
            raise NotFoundError("Workshop not found")
        return workshop

    @staticmethod
    def _ensure_draftable(order: ServiceOrder) -> None:
        if order.status not in ESTIMATE_DRAFT_STATUSES:
            raise ConflictError(
                ErrorCode.ESTIMATE_NOT_EDITABLE,
                "Estimates are prepared before the client approval",
            )
