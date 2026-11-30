import calendar
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, timedelta

from app.models.enums import MaintenanceKind, MaintenanceState

DUE_SOON_DAYS = 30
DUE_SOON_KILOMETRES = 1000
NO_HISTORY_CYCLE_KEY = "none"
MONTHS_PER_YEAR = 12


@dataclass(frozen=True)
class MaintenanceRule:
    kind: MaintenanceKind
    months: int
    kilometres: int | None


MAINTENANCE_RULES: tuple[MaintenanceRule, ...] = (
    MaintenanceRule(MaintenanceKind.OIL_CHANGE, months=12, kilometres=15_000),
    MaintenanceRule(MaintenanceKind.TECHNICAL_INSPECTION, months=12, kilometres=None),
    MaintenanceRule(MaintenanceKind.BRAKE_FLUID, months=24, kilometres=None),
    MaintenanceRule(MaintenanceKind.AIR_CONDITIONING, months=12, kilometres=None),
    MaintenanceRule(MaintenanceKind.TIMING_BELT, months=60, kilometres=120_000),
)


@dataclass(frozen=True)
class MaintenanceEvent:
    kind: MaintenanceKind
    performed_on: date
    mileage_km: int | None


@dataclass(frozen=True)
class MaintenanceStatus:
    rule: MaintenanceRule
    state: MaintenanceState
    last_performed_on: date | None
    last_mileage_km: int | None
    due_on: date | None
    due_mileage_km: int | None

    @property
    def cycle_key(self) -> str:
        if self.last_performed_on is None:
            return NO_HISTORY_CYCLE_KEY
        return self.last_performed_on.isoformat()

    @property
    def needs_attention(self) -> bool:
        return self.state in {MaintenanceState.DUE_SOON, MaintenanceState.OVERDUE}


def add_months(start: date, months: int) -> date:
    month_index = start.month - 1 + months
    year = start.year + month_index // MONTHS_PER_YEAR
    month = month_index % MONTHS_PER_YEAR + 1
    day = min(start.day, calendar.monthrange(year, month)[1])
    return date(year, month, day)


def latest_event(
    events: Iterable[MaintenanceEvent], kind: MaintenanceKind
) -> MaintenanceEvent | None:
    matching = [event for event in events if event.kind is kind]
    if not matching:
        return None
    return max(matching, key=lambda event: (event.performed_on, event.mileage_km or 0))


def kilometres_left(current_mileage_km: int | None, due_mileage_km: int | None) -> int | None:
    if current_mileage_km is None or due_mileage_km is None:
        return None
    return due_mileage_km - current_mileage_km


def classify(
    *,
    today: date,
    current_mileage_km: int | None,
    due_on: date,
    due_mileage_km: int | None,
) -> MaintenanceState:
    remaining_km = kilometres_left(current_mileage_km, due_mileage_km)
    if today > due_on or (remaining_km is not None and remaining_km <= 0):
        return MaintenanceState.OVERDUE
    if today >= due_on - timedelta(days=DUE_SOON_DAYS) or (
        remaining_km is not None and remaining_km <= DUE_SOON_KILOMETRES
    ):
        return MaintenanceState.DUE_SOON
    return MaintenanceState.OK


def rule_status(
    rule: MaintenanceRule,
    events: Iterable[MaintenanceEvent],
    *,
    current_mileage_km: int | None,
    today: date,
) -> MaintenanceStatus:
    last = latest_event(events, rule.kind)
    if last is None:
        return MaintenanceStatus(
            rule=rule,
            state=MaintenanceState.UNKNOWN,
            last_performed_on=None,
            last_mileage_km=None,
            due_on=None,
            due_mileage_km=None,
        )
    due_on = add_months(last.performed_on, rule.months)
    due_mileage_km = (
        last.mileage_km + rule.kilometres
        if rule.kilometres is not None and last.mileage_km is not None
        else None
    )
    return MaintenanceStatus(
        rule=rule,
        state=classify(
            today=today,
            current_mileage_km=current_mileage_km,
            due_on=due_on,
            due_mileage_km=due_mileage_km,
        ),
        last_performed_on=last.performed_on,
        last_mileage_km=last.mileage_km,
        due_on=due_on,
        due_mileage_km=due_mileage_km,
    )


def maintenance_plan(
    events: Iterable[MaintenanceEvent],
    *,
    current_mileage_km: int | None,
    today: date,
) -> list[MaintenanceStatus]:
    collected = list(events)
    return [
        rule_status(rule, collected, current_mileage_km=current_mileage_km, today=today)
        for rule in MAINTENANCE_RULES
    ]
