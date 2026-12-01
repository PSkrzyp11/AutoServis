import uuid
from dataclasses import asdict, dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import get_logger
from app.core.money import PERCENT_DIVISOR, round_money
from app.core.security import hash_password
from app.core.text import slugify
from app.core.time import utc_now
from app.models.appointment import Appointment
from app.models.bay import Bay
from app.models.enums import (
    AppointmentStatus,
    EstimateItemType,
    EstimateStatus,
    InvoiceStatus,
    OrderStatus,
    QuantityUnit,
    StockMovementReason,
    UserRole,
)
from app.models.estimate import Estimate, EstimateItem
from app.models.inventory import Part, StockMovement
from app.models.invoice import BillingProfile
from app.models.service_book import VehicleServiceEntry
from app.models.service_order import OrderStatusHistory, ServiceOrder
from app.models.service_type import ServiceType
from app.models.user import User
from app.models.vehicle import Vehicle
from app.models.workshop import Workshop, WorkshopClosure, WorkshopMember
from app.repositories.inventory_repository import PartRepository
from app.repositories.invoice_repository import InvoiceRepository
from app.repositories.order_repository import OrderRepository
from app.repositories.service_book_repository import ServiceBookRepository
from app.repositories.user_repository import UserRepository
from app.repositories.vehicle_repository import VehicleRepository
from app.repositories.workshop_repository import WorkshopRepository
from app.repositories.workshop_resource_repository import BayRepository, ServiceTypeRepository
from app.repositories.workshop_schedule_repository import WorkshopScheduleRepository
from app.schemas.service_type import ServiceTypeCreate
from app.schemas.vehicle import VehicleCreate
from app.schemas.workshop import OpeningHoursUpdate, WorkshopCreate
from app.seed.history import SeedMissedVisit, generate_history
from app.seed.schemas import (
    INVOICED_STATUSES,
    SeedClient,
    SeedData,
    SeedOrder,
    SeedPart,
    SeedPerson,
    SeedWorkshop,
    order_path,
)
from app.services.estimate_pricing import PricedLine, estimate_totals, line_amounts
from app.services.invoice_issuer import InvoiceIssuer
from app.services.order_workflow import is_closed
from app.services.service_book_service import local_today
from app.services.workshop_schedule_service import WorkshopScheduleService
from app.services.workshop_service import WorkshopService

MAX_HISTORY_STEP = timedelta(hours=3)
LABOR_VAT_RATE = Decimal(23)
DEMO_PAYMENT_DAYS = 7
DEMO_DAILY_KILOMETRES = 40

logger = get_logger()


@dataclass
class SeedSummary:
    users_created: int = 0
    workshops_created: int = 0
    memberships_created: int = 0
    bays_created: int = 0
    service_types_created: int = 0
    closures_created: int = 0
    vehicles_created: int = 0
    orders_created: int = 0
    parts_created: int = 0
    estimates_created: int = 0
    invoices_created: int = 0
    billing_profiles_created: int = 0
    service_entries_created: int = 0
    missed_visits_created: int = 0


def intake_mileage(current_mileage_km: int | None, days_ago: int) -> int | None:
    if current_mileage_km is None:
        return None
    return max(0, current_mileage_km - days_ago * DEMO_DAILY_KILOMETRES)


def adjusted_price(price: Decimal, adjustment_percent: int) -> Decimal:
    return round_money(price * (PERCENT_DIVISOR + adjustment_percent) / PERCENT_DIVISOR)


class DemoSeeder:
    def __init__(self, session: AsyncSession, password: str) -> None:
        self._session = session
        self._password_hash = hash_password(password)
        self._users = UserRepository(session)
        self._workshops = WorkshopRepository(session)
        self._schedule = WorkshopScheduleRepository(session)
        self._bays = BayRepository(session)
        self._service_types = ServiceTypeRepository(session)
        self._vehicles = VehicleRepository(session)
        self._orders = OrderRepository(session)
        self._invoices = InvoiceRepository(session)
        self._parts = PartRepository(session)
        self._service_book = ServiceBookRepository(session)
        self._workshop_service = WorkshopService(session)
        self._schedule_service = WorkshopScheduleService(session)
        self._summary = SeedSummary()

    async def run(self, data: SeedData) -> SeedSummary:
        for workshop_data in data.workshops:
            await self._seed_workshop(workshop_data, data.service_catalog, data.parts_catalog)
        for client_data in data.clients:
            client = await self._ensure_user(client_data, UserRole.CLIENT)
            for vehicle_data in client_data.vehicles:
                await self._ensure_vehicle(client, vehicle_data)
            await self._ensure_billing_profile(client, client_data)
            await self._ensure_service_entries(client, client_data)
        history = generate_history(data, local_today())
        await self._seed_orders([*history.orders, *data.orders], history.missed_visits)
        await self._session.commit()
        logger.info("demo_data_seeded", **asdict(self._summary))
        return self._summary

    async def _seed_workshop(
        self,
        data: SeedWorkshop,
        service_catalog: list[ServiceTypeCreate],
        parts_catalog: list[SeedPart],
    ) -> None:
        workshop = await self._ensure_workshop(data)
        if not await self._schedule.list_opening_hours(workshop.id):
            await self._schedule_service.replace_opening_hours(
                workshop,
                OpeningHoursUpdate(days=data.opening_hours),
            )
        await self._ensure_closures(workshop, data)
        await self._ensure_bays(workshop, data)
        await self._ensure_service_types(workshop, service_catalog, data.price_adjustment_percent)
        await self._ensure_parts(workshop, data, parts_catalog)
        for staff_data in data.staff:
            staff_member = await self._ensure_user(staff_data, staff_data.role)
            await self._ensure_membership(workshop, staff_member)

    async def _ensure_workshop(self, data: SeedWorkshop) -> Workshop:
        existing = await self._workshops.get_by_slug(slugify(data.name))
        if existing is not None:
            return existing
        self._summary.workshops_created += 1
        workshop_fields = data.model_dump(include=set(WorkshopCreate.model_fields))
        return await self._workshop_service.create(WorkshopCreate.model_validate(workshop_fields))

    async def _ensure_closures(self, workshop: Workshop, data: SeedWorkshop) -> None:
        for closure in data.closures:
            if await self._schedule.closure_exists(workshop.id, closure.closed_on):
                continue
            self._schedule.add_closure(
                WorkshopClosure(
                    workshop_id=workshop.id,
                    closed_on=closure.closed_on,
                    reason=closure.reason,
                )
            )
            self._summary.closures_created += 1

    async def _ensure_bays(self, workshop: Workshop, data: SeedWorkshop) -> None:
        for bay in data.bays:
            if await self._bays.name_taken(workshop.id, bay.name):
                continue
            self._bays.add(Bay(workshop_id=workshop.id, name=bay.name, type=bay.type))
            self._summary.bays_created += 1

    async def _ensure_service_types(
        self,
        workshop: Workshop,
        service_catalog: list[ServiceTypeCreate],
        price_adjustment_percent: int,
    ) -> None:
        for service in service_catalog:
            if await self._service_types.name_taken(workshop.id, service.name):
                continue
            self._service_types.add(
                ServiceType(
                    workshop_id=workshop.id,
                    name=service.name,
                    duration_minutes=service.duration_minutes,
                    base_price_net=adjusted_price(
                        service.base_price_net,
                        price_adjustment_percent,
                    ),
                    vat_rate=service.vat_rate,
                    required_bay_type=service.required_bay_type,
                    maintenance_kind=service.maintenance_kind,
                )
            )
            self._summary.service_types_created += 1

    async def _ensure_user(self, data: SeedPerson, role: UserRole) -> User:
        existing = await self._users.get_by_email(data.email)
        if existing is not None:
            return existing
        user = User(
            email=data.email,
            full_name=data.full_name,
            phone=data.phone,
            role=role,
            password_hash=self._password_hash,
            is_active=True,
        )
        self._users.add(user)
        await self._session.flush()
        self._summary.users_created += 1
        return user

    async def _ensure_billing_profile(self, client: User, data: SeedClient) -> None:
        if data.billing is None or await self._invoices.get_billing_profile(client.id):
            return
        self._invoices.add_billing_profile(
            BillingProfile(user_id=client.id, **data.billing.model_dump())
        )
        await self._session.flush()
        self._summary.billing_profiles_created += 1

    async def _ensure_service_entries(self, owner: User, data: SeedClient) -> None:
        today = local_today()
        seeded_vehicles: set[uuid.UUID] = set()
        for entry in data.service_entries:
            vehicle = await self._vehicles.find_active_by_owner_and_plate(
                owner.id, entry.plate_number
            )
            if vehicle is None:
                continue
            if vehicle.id not in seeded_vehicles and await self._service_book.entries([vehicle.id]):
                continue
            seeded_vehicles.add(vehicle.id)
            self._service_book.add_entry(
                VehicleServiceEntry(
                    vehicle_id=vehicle.id,
                    performed_on=today - timedelta(days=entry.days_ago),
                    mileage_km=entry.mileage_km,
                    maintenance_kind=entry.maintenance_kind,
                    description=entry.description,
                    workshop_name=entry.workshop_name,
                )
            )
            self._summary.service_entries_created += 1
        await self._session.flush()

    async def _ensure_membership(self, workshop: Workshop, user: User) -> None:
        if await self._workshops.is_member(user.id, workshop.id):
            return
        self._workshops.add_member(WorkshopMember(user_id=user.id, workshop_id=workshop.id))
        await self._session.flush()
        self._summary.memberships_created += 1

    async def _ensure_vehicle(self, owner: User, data: VehicleCreate) -> None:
        if await self._vehicles.find_active_by_owner_and_plate(owner.id, data.plate_number):
            return
        if data.vin is not None and await self._vehicles.vin_taken(data.vin):
            return
        self._vehicles.add(
            Vehicle(
                owner_id=owner.id,
                make=data.make,
                model=data.model,
                production_year=data.production_year,
                plate_number=data.plate_number,
                vin=data.vin,
                mileage_km=data.mileage_km,
                engine=data.engine,
            )
        )
        await self._session.flush()
        self._summary.vehicles_created += 1

    async def _seed_orders(
        self,
        orders: list[SeedOrder],
        missed_visits: list[SeedMissedVisit],
    ) -> None:
        workshops_seeded_now: set[uuid.UUID] = set()
        for data in orders:
            workshop = await self._workshops.get_by_slug(slugify(data.workshop))
            if workshop is None:
                message = f"Unknown workshop in demo orders: {data.workshop}"
                raise ValueError(message)
            if workshop.id not in workshops_seeded_now and await self._orders.workshop_has_orders(
                workshop.id
            ):
                continue
            workshops_seeded_now.add(workshop.id)
            await self._create_order(workshop, data)
        for visit in missed_visits:
            workshop = await self._workshops.get_by_slug(slugify(visit.workshop))
            if workshop is not None and workshop.id in workshops_seeded_now:
                await self._create_missed_visit(workshop, visit)

    async def _create_missed_visit(self, workshop: Workshop, visit: SeedMissedVisit) -> None:
        client = await self._users.get_by_email(visit.client_email)
        vehicle = (
            await self._vehicles.find_active_by_owner_and_plate(client.id, visit.plate_number)
            if client
            else None
        )
        service_type = await self._service_types.get_by_name(workshop.id, visit.service)
        bay = await self._bays.get_by_name(workshop.id, visit.bay)
        if client is None or vehicle is None or service_type is None or bay is None:
            message = f"Demo visit references missing data: {visit.plate_number}"
            raise ValueError(message)
        timezone = ZoneInfo(workshop.timezone)
        local_day = utc_now().astimezone(timezone).date() - timedelta(days=visit.days_ago)
        start_at = datetime.combine(local_day, visit.start_time, tzinfo=timezone).astimezone(UTC)
        self._session.add(
            Appointment(
                workshop_id=workshop.id,
                bay_id=bay.id,
                vehicle_id=vehicle.id,
                client_id=client.id,
                service_type_id=service_type.id,
                start_at=start_at,
                end_at=start_at + timedelta(minutes=service_type.duration_minutes),
                status=AppointmentStatus.NO_SHOW,
                reminder_sent_at=start_at,
            )
        )
        await self._session.flush()
        self._summary.missed_visits_created += 1

    async def _create_order(self, workshop: Workshop, data: SeedOrder) -> None:
        client = await self._users.get_by_email(data.client_email)
        vehicle = (
            await self._vehicles.find_active_by_owner_and_plate(client.id, data.plate_number)
            if client
            else None
        )
        service_type = await self._service_types.get_by_name(workshop.id, data.service)
        bay = await self._bays.get_by_name(workshop.id, data.bay)
        mechanic = (
            await self._users.get_by_email(data.mechanic_email) if data.mechanic_email else None
        )
        if client is None or vehicle is None or service_type is None or bay is None:
            message = f"Demo order references missing data: {data.plate_number}"
            raise ValueError(message)

        timezone = ZoneInfo(workshop.timezone)
        local_day = utc_now().astimezone(timezone).date() - timedelta(days=data.days_ago)
        start_at = datetime.combine(local_day, data.start_time, tzinfo=timezone).astimezone(UTC)
        appointment = Appointment(
            workshop_id=workshop.id,
            bay_id=bay.id,
            vehicle_id=vehicle.id,
            client_id=client.id,
            service_type_id=service_type.id,
            start_at=start_at,
            end_at=start_at + timedelta(minutes=service_type.duration_minutes),
            status=AppointmentStatus.CHECKED_IN,
            reminder_sent_at=start_at,
        )
        self._session.add(appointment)
        await self._session.flush()

        path = order_path(data)
        longest_step = (
            timedelta(minutes=data.step_minutes) if data.step_minutes else MAX_HISTORY_STEP
        )
        step = min(longest_step, (utc_now() - start_at) / len(path))
        changed_at = [start_at + step * index for index in range(len(path))]
        order = ServiceOrder(
            id=uuid.uuid4(),
            workshop_id=workshop.id,
            appointment_id=appointment.id,
            mechanic_id=mechanic.id if mechanic else None,
            status=data.status,
            diagnosis=data.diagnosis,
            intake_mileage_km=intake_mileage(vehicle.mileage_km, data.days_ago),
            status_changed_at=changed_at[-1],
            closed_at=changed_at[-1] if is_closed(data.status) else None,
            created_at=start_at,
        )
        self._orders.add(order)
        for index, status in enumerate(path):
            self._orders.add_history(
                OrderStatusHistory(
                    order_id=order.id,
                    from_status=path[index - 1] if index else None,
                    to_status=status,
                    changed_by_id=mechanic.id if mechanic else None,
                    changed_at=changed_at[index],
                )
            )
        await self._session.flush()
        self._summary.orders_created += 1
        if data.estimate:
            await self._create_estimate(
                workshop,
                order,
                data,
                path=path,
                changed_at=changed_at,
                client_id=client.id,
            )
        if data.status in INVOICED_STATUSES:
            ready_at = changed_at[path.index(OrderStatus.READY)]
            await self._create_invoice(order, data, ready_at=ready_at, closed_at=changed_at[-1])

    async def _create_invoice(
        self,
        order: ServiceOrder,
        data: SeedOrder,
        *,
        ready_at: datetime,
        closed_at: datetime,
    ) -> None:
        await self._session.flush()
        detailed = await self._orders.get_detailed(order.id)
        if detailed is None:
            message = f"Demo order disappeared before invoicing: {data.plate_number}"
            raise ValueError(message)
        timezone = ZoneInfo(detailed.appointment.workshop.timezone)
        invoice = await InvoiceIssuer(self._session, DEMO_PAYMENT_DAYS).create(
            detailed,
            None,
            ready_at.astimezone(timezone).date(),
        )
        invoice.issued_email_sent_at = ready_at
        if data.paid_with is not None:
            invoice.status = InvoiceStatus.PAID
            invoice.payment_method = data.paid_with
            invoice.paid_at = closed_at
            invoice.payment_recorded_by_id = order.mechanic_id
        await self._session.flush()
        self._summary.invoices_created += 1

    async def _ensure_parts(
        self,
        workshop: Workshop,
        data: SeedWorkshop,
        parts_catalog: list[SeedPart],
    ) -> None:
        catalog = {part.sku: part for part in parts_catalog}
        for sku, quantity in data.stock.items():
            part_data = catalog.get(sku)
            if part_data is None:
                message = f"Unknown SKU in demo stock: {sku}"
                raise ValueError(message)
            if await self._parts.get_by_sku(workshop.id, part_data.sku) is not None:
                continue
            part = Part(
                id=uuid.uuid4(),
                workshop_id=workshop.id,
                sku=part_data.sku,
                name=part_data.name,
                unit=part_data.unit,
                unit_price_net=adjusted_price(
                    part_data.unit_price_net,
                    data.price_adjustment_percent,
                ),
                vat_rate=part_data.vat_rate,
                min_quantity=part_data.min_quantity,
                quantity=quantity,
                is_active=True,
            )
            self._parts.add(part)
            if quantity > 0:
                self._parts.add_movement(
                    StockMovement(
                        part_id=part.id,
                        reason=StockMovementReason.DELIVERY,
                        delta=quantity,
                        quantity_after=quantity,
                    )
                )
            self._summary.parts_created += 1
        await self._session.flush()

    async def _create_estimate(
        self,
        workshop: Workshop,
        order: ServiceOrder,
        data: SeedOrder,
        *,
        path: list[OrderStatus],
        changed_at: list[datetime],
        client_id: uuid.UUID,
    ) -> None:
        approval_index = path.index(OrderStatus.WAITING_FOR_APPROVAL)
        decided = data.status is not OrderStatus.WAITING_FOR_APPROVAL
        accepted = decided and not data.estimate_rejected
        decided_at = changed_at[approval_index + 1] if decided else None
        if not decided:
            estimate_status = EstimateStatus.SENT
        elif accepted:
            estimate_status = EstimateStatus.ACCEPTED
        else:
            estimate_status = EstimateStatus.REJECTED
        estimate = Estimate(
            id=uuid.uuid4(),
            order_id=order.id,
            version=1,
            status=estimate_status,
            created_by_id=order.mechanic_id,
            sent_at=changed_at[approval_index],
            decided_at=decided_at,
            decided_by_id=client_id if decided else None,
        )
        self._session.add(estimate)
        priced: list[PricedLine] = []
        used_parts: list[tuple[Part, Decimal]] = []
        for position, item in enumerate(data.estimate, start=1):
            part = await self._parts.get_by_sku(workshop.id, item.part) if item.part else None
            if item.part and part is None:
                message = f"Unknown SKU in demo estimate: {item.part}"
                raise ValueError(message)
            item_type = EstimateItemType.PART if part else EstimateItemType.LABOR
            unit_price = part.unit_price_net if part else workshop.labor_rate_net
            vat_rate = part.vat_rate if part else LABOR_VAT_RATE
            amounts = line_amounts(item.quantity, unit_price, vat_rate)
            priced.append(PricedLine(type=item_type, amounts=amounts))
            self._session.add(
                EstimateItem(
                    estimate_id=estimate.id,
                    position=position,
                    type=item_type,
                    part_id=part.id if part else None,
                    name=part.name if part else item.labor or "",
                    quantity=item.quantity,
                    unit=part.unit if part else QuantityUnit.HOUR,
                    unit_price_net=unit_price,
                    vat_rate=vat_rate,
                    net_amount=amounts.net,
                    vat_amount=amounts.vat,
                    gross_amount=amounts.gross,
                )
            )
            if part:
                used_parts.append((part, item.quantity))
        totals = estimate_totals(priced)
        estimate.labor_net = totals.labor_net
        estimate.parts_net = totals.parts_net
        estimate.total_net = totals.total_net
        estimate.total_vat = totals.total_vat
        estimate.total_gross = totals.total_gross
        await self._session.flush()
        if accepted and data.consumes_stock:
            for part, quantity in used_parts:
                part.quantity -= quantity
                self._parts.add_movement(
                    StockMovement(
                        part_id=part.id,
                        order_id=order.id,
                        estimate_id=estimate.id,
                        reason=StockMovementReason.ESTIMATE_ACCEPTED,
                        delta=-quantity,
                        quantity_after=part.quantity,
                        created_by_id=client_id,
                        created_at=decided_at,
                    )
                )
        await self._session.flush()
        self._summary.estimates_created += 1
