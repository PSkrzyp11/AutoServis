import random
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from enum import StrEnum

from app.models.enums import OrderStatus, UserRole
from app.seed.schemas import (
    MAX_PERCENT,
    SeedData,
    SeedHistoryTemplate,
    SeedOrder,
    SeedOrderHistory,
    SeedWorkshop,
)

BAY_SLOT_MINUTES = 240


class VisitOutcome(StrEnum):
    NO_SHOW = "NO_SHOW"
    CANCELLED = "CANCELLED"
    REJECTED = "REJECTED"
    COMPLETED = "COMPLETED"


@dataclass(frozen=True)
class SeedMissedVisit:
    workshop: str
    client_email: str
    plate_number: str
    service: str
    bay: str
    days_ago: int
    start_time: time


@dataclass(frozen=True)
class GeneratedHistory:
    orders: list[SeedOrder]
    missed_visits: list[SeedMissedVisit]


@dataclass(frozen=True)
class DemoVehicle:
    client_email: str
    plate_number: str


@dataclass(frozen=True)
class VisitSlot:
    workshop: SeedWorkshop
    template: SeedHistoryTemplate
    vehicle: DemoVehicle
    days_ago: int
    start_time: time


def open_weekdays(workshop: SeedWorkshop) -> set[int]:
    return {entry.weekday for entry in workshop.opening_hours}


def mechanics_of(workshop: SeedWorkshop) -> list[str]:
    return [member.email for member in workshop.staff if member.role is UserRole.MECHANIC]


def slot_time(first_visit: time, slot_index: int) -> time:
    start = datetime.combine(date.min, first_visit) + timedelta(
        minutes=BAY_SLOT_MINUTES * slot_index
    )
    return start.time()


def outcome_of(history: SeedOrderHistory, roll: int) -> VisitOutcome:
    thresholds = (
        (VisitOutcome.NO_SHOW, history.no_show_percent),
        (VisitOutcome.CANCELLED, history.no_show_percent + history.cancelled_percent),
        (
            VisitOutcome.REJECTED,
            history.no_show_percent + history.cancelled_percent + history.rejected_percent,
        ),
    )
    for outcome, limit in thresholds:
        if roll < limit:
            return outcome
    return VisitOutcome.COMPLETED


def build_order(
    history: SeedOrderHistory,
    slot: VisitSlot,
    outcome: VisitOutcome,
    rng: random.Random,
) -> SeedOrder:
    mechanics = mechanics_of(slot.workshop)
    common = {
        "workshop": slot.workshop.name,
        "client_email": slot.vehicle.client_email,
        "plate_number": slot.vehicle.plate_number,
        "service": slot.template.service,
        "bay": slot.template.bay,
        "mechanic_email": rng.choice(mechanics) if mechanics else None,
        "days_ago": slot.days_ago,
        "start_time": slot.start_time,
        "consumes_stock": False,
        "step_minutes": rng.randint(history.min_step_minutes, history.max_step_minutes),
    }
    if outcome is VisitOutcome.CANCELLED:
        return SeedOrder.model_validate({**common, "status": OrderStatus.CANCELLED})
    if outcome is VisitOutcome.REJECTED:
        return SeedOrder.model_validate(
            {
                **common,
                "status": OrderStatus.CANCELLED,
                "diagnosis": slot.template.diagnosis,
                "estimate": slot.template.estimate,
                "estimate_rejected": True,
            }
        )
    paid = rng.randrange(MAX_PERCENT) >= history.unpaid_percent
    return SeedOrder.model_validate(
        {
            **common,
            "status": OrderStatus.COMPLETED,
            "diagnosis": slot.template.diagnosis,
            "estimate": slot.template.estimate,
            "paid_with": rng.choice(history.payment_methods) if paid else None,
        }
    )


def generate_history(data: SeedData, today: date) -> GeneratedHistory:
    history = data.order_history
    if history is None:
        return GeneratedHistory(orders=[], missed_visits=[])
    rng = random.Random(history.random_seed)
    workshops = {workshop.name: workshop for workshop in data.workshops}
    vehicles = [
        DemoVehicle(client_email=client.email, plate_number=vehicle.plate_number)
        for client in data.clients
        for vehicle in client.vehicles
        if vehicle.plate_number not in history.excluded_plates
    ]
    orders: list[SeedOrder] = []
    missed: list[SeedMissedVisit] = []
    for days_ago in range(history.to_days_ago, history.from_days_ago - 1, -1):
        weekday = (today - timedelta(days=days_ago)).isoweekday()
        available = list(vehicles)
        rng.shuffle(available)
        for plan in history.workshops:
            workshop = workshops.get(plan.workshop)
            if workshop is None:
                message = f"Unknown workshop in demo history: {plan.workshop}"
                raise ValueError(message)
            if weekday not in open_weekdays(workshop):
                continue
            visits = rng.randint(history.min_visits_per_day, history.max_visits_per_day)
            used_slots: dict[str, int] = {}
            for _ in range(visits):
                template = rng.choice(plan.templates)
                slot_index = used_slots.get(template.bay, 0)
                used_slots[template.bay] = slot_index + 1
                slot = VisitSlot(
                    workshop=workshop,
                    template=template,
                    vehicle=available.pop(),
                    days_ago=days_ago,
                    start_time=slot_time(history.first_visit_time, slot_index),
                )
                outcome = outcome_of(history, rng.randrange(MAX_PERCENT))
                if outcome is VisitOutcome.NO_SHOW:
                    missed.append(
                        SeedMissedVisit(
                            workshop=workshop.name,
                            client_email=slot.vehicle.client_email,
                            plate_number=slot.vehicle.plate_number,
                            service=slot.template.service,
                            bay=slot.template.bay,
                            days_ago=days_ago,
                            start_time=slot.start_time,
                        )
                    )
                    continue
                orders.append(build_order(history, slot, outcome, rng))
    return GeneratedHistory(orders=orders, missed_visits=missed)
