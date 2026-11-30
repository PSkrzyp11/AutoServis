import uuid
from collections.abc import AsyncIterator, Sequence
from dataclasses import dataclass
from datetime import timedelta
from decimal import Decimal

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.errors import AppError
from app.core.time import utc_now
from app.models.appointment import Appointment
from app.models.enums import (
    AppointmentStatus,
    EstimateDecision,
    EstimateItemType,
    EstimateStatus,
    OrderStatus,
    QuantityUnit,
)
from app.models.estimate import Estimate, EstimateItem
from app.models.inventory import Part
from app.models.service_order import ServiceOrder
from app.models.user import User
from app.services.estimate_service import EstimateService
from app.services.outbox import Outbox
from tests.concurrency import run_concurrently
from tests.factories import (
    create_bay,
    create_part,
    create_service_type,
    create_user,
    create_vehicle,
    create_workshop,
)
from tests.fakes import FakeEventPublisher, FakeTaskQueue

CLEANUP_STATEMENT = text("TRUNCATE users, workshops RESTART IDENTITY CASCADE")
STOCK = "10"


@dataclass
class PendingEstimate:
    client: User
    order_id: uuid.UUID
    estimate_id: uuid.UUID


@dataclass
class CommittedEstimates:
    parts: list[Part]
    pending: list[PendingEstimate]


@pytest.fixture
async def session_factory(engine: AsyncEngine) -> AsyncIterator[async_sessionmaker[AsyncSession]]:
    factory = async_sessionmaker(engine, expire_on_commit=False)
    yield factory
    async with engine.begin() as connection:
        await connection.execute(CLEANUP_STATEMENT)


async def sent_estimate(
    session: AsyncSession,
    appointment: Appointment,
    parts: Sequence[Part],
) -> uuid.UUID:
    order = ServiceOrder(
        workshop_id=appointment.workshop_id,
        appointment_id=appointment.id,
        status=OrderStatus.WAITING_FOR_APPROVAL,
        diagnosis="Wymiana części",
    )
    session.add(order)
    await session.flush()
    estimate = Estimate(order_id=order.id, version=1, status=EstimateStatus.SENT)
    session.add(estimate)
    await session.flush()
    session.add_all(
        EstimateItem(
            estimate_id=estimate.id,
            position=position,
            type=EstimateItemType.PART,
            part_id=part.id,
            name=part.name,
            quantity=Decimal(1),
            unit=QuantityUnit.PIECE,
            unit_price_net=part.unit_price_net,
            vat_rate=part.vat_rate,
            net_amount=part.unit_price_net,
            vat_amount=Decimal(0),
            gross_amount=part.unit_price_net,
        )
        for position, part in enumerate(parts, start=1)
    )
    await session.commit()
    return order.id


@pytest.fixture
async def committed(session_factory: async_sessionmaker[AsyncSession]) -> CommittedEstimates:
    async with session_factory() as session:
        workshop = await create_workshop(session)
        service_type = await create_service_type(session, workshop)
        parts = [
            await create_part(session, workshop, sku="FILTR", name="Filtr oleju", quantity=STOCK),
            await create_part(session, workshop, sku="SWIECA", name="Świeca", quantity=STOCK),
        ]
        pending = []
        for index, ordered_parts in enumerate((parts, parts[::-1])):
            owner = await create_user(session, email=f"klient{index}@example.com")
            vehicle = await create_vehicle(session, owner, plate_number=f"WA2000{index}")
            bay = await create_bay(session, workshop, name=f"Stanowisko {index}")
            start_at = utc_now() - timedelta(hours=1)
            appointment = Appointment(
                workshop_id=workshop.id,
                bay_id=bay.id,
                vehicle_id=vehicle.id,
                client_id=owner.id,
                service_type_id=service_type.id,
                start_at=start_at,
                end_at=start_at + timedelta(hours=1),
                status=AppointmentStatus.CHECKED_IN,
            )
            session.add(appointment)
            await session.flush()
            order_id = await sent_estimate(session, appointment, ordered_parts)
            estimate_id = await session.scalar(
                text("SELECT id FROM estimates WHERE order_id = :order_id"),
                {"order_id": order_id},
            )
            assert isinstance(estimate_id, uuid.UUID)
            pending.append(PendingEstimate(owner, order_id, estimate_id))
    return CommittedEstimates(parts=parts, pending=pending)


async def accept_in_own_session(
    session_factory: async_sessionmaker[AsyncSession],
    settings: Settings,
    pending: PendingEstimate,
) -> str:
    async with session_factory() as session:
        service = EstimateService(session, settings, Outbox(FakeEventPublisher(), FakeTaskQueue()))
        try:
            estimate = await service.decide_by_client(
                pending.client,
                pending.order_id,
                pending.estimate_id,
                EstimateDecision.ACCEPT,
            )
        except AppError as error:
            return error.code.value
        return estimate.status.value


async def stock_levels(session_factory: async_sessionmaker[AsyncSession]) -> list[Decimal]:
    async with session_factory() as session:
        result = await session.execute(text("SELECT quantity FROM parts ORDER BY sku"))
        return [row[0] for row in result.all()]


async def test_parallel_acceptances_sharing_parts_do_not_deadlock(
    session_factory: async_sessionmaker[AsyncSession],
    settings: Settings,
    committed: CommittedEstimates,
) -> None:
    outcomes = await run_concurrently(
        *(accept_in_own_session(session_factory, settings, item) for item in committed.pending)
    )

    assert outcomes == ["ACCEPTED", "ACCEPTED"]
    assert await stock_levels(session_factory) == [Decimal("8.00"), Decimal("8.00")]


async def test_double_acceptance_takes_parts_once(
    session_factory: async_sessionmaker[AsyncSession],
    settings: Settings,
    committed: CommittedEstimates,
) -> None:
    pending = committed.pending[0]

    outcomes = await run_concurrently(
        accept_in_own_session(session_factory, settings, pending),
        accept_in_own_session(session_factory, settings, pending),
    )

    assert sorted(outcomes) == ["ACCEPTED", "ESTIMATE_NOT_PENDING"]
    assert await stock_levels(session_factory) == [Decimal("9.00"), Decimal("9.00")]
