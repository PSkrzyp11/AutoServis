from datetime import date, timedelta

import pytest

from app.models.enums import MaintenanceKind, MaintenanceState
from app.services.maintenance_schedule import (
    MAINTENANCE_RULES,
    NO_HISTORY_CYCLE_KEY,
    MaintenanceEvent,
    MaintenanceStatus,
    add_months,
    maintenance_plan,
)

TODAY = date(2026, 11, 30)


def status_of(
    kind: MaintenanceKind,
    events: list[MaintenanceEvent],
    *,
    current_mileage_km: int | None = None,
) -> MaintenanceStatus:
    plan = maintenance_plan(events, current_mileage_km=current_mileage_km, today=TODAY)
    return next(item for item in plan if item.rule.kind is kind)


@pytest.mark.parametrize(
    ("start", "months", "expected"),
    [
        (date(2026, 1, 31), 1, date(2026, 2, 28)),
        (date(2023, 1, 31), 13, date(2024, 2, 29)),
        (date(2026, 11, 15), 12, date(2027, 11, 15)),
        (date(2026, 7, 10), 60, date(2031, 7, 10)),
    ],
)
def test_add_months_clamps_to_month_end(start: date, months: int, expected: date) -> None:
    assert add_months(start, months) == expected


def test_plan_covers_every_rule_and_is_unknown_without_history() -> None:
    plan = maintenance_plan([], current_mileage_km=50_000, today=TODAY)

    assert [item.rule.kind for item in plan] == [rule.kind for rule in MAINTENANCE_RULES]
    assert all(item.state is MaintenanceState.UNKNOWN for item in plan)
    assert all(item.cycle_key == NO_HISTORY_CYCLE_KEY for item in plan)
    assert not any(item.needs_attention for item in plan)


@pytest.mark.parametrize(
    ("days_ago", "expected"),
    [
        (200, MaintenanceState.OK),
        (340, MaintenanceState.DUE_SOON),
        (400, MaintenanceState.OVERDUE),
    ],
)
def test_state_follows_the_date_interval(days_ago: int, expected: MaintenanceState) -> None:
    performed_on = TODAY - timedelta(days=days_ago)
    events = [MaintenanceEvent(MaintenanceKind.TECHNICAL_INSPECTION, performed_on, None)]

    status = status_of(MaintenanceKind.TECHNICAL_INSPECTION, events, current_mileage_km=90_000)

    assert status.state is expected
    assert status.due_on == add_months(performed_on, 12)
    assert status.due_mileage_km is None
    assert status.cycle_key == performed_on.isoformat()


@pytest.mark.parametrize(
    ("current_mileage_km", "expected"),
    [
        (60_000, MaintenanceState.OK),
        (64_200, MaintenanceState.DUE_SOON),
        (65_000, MaintenanceState.OVERDUE),
        (None, MaintenanceState.OK),
    ],
)
def test_state_follows_the_mileage_interval(
    current_mileage_km: int | None,
    expected: MaintenanceState,
) -> None:
    events = [MaintenanceEvent(MaintenanceKind.OIL_CHANGE, TODAY - timedelta(days=60), 50_000)]

    status = status_of(MaintenanceKind.OIL_CHANGE, events, current_mileage_km=current_mileage_km)

    assert status.due_mileage_km == 65_000
    assert status.state is expected


def test_latest_event_of_the_kind_counts() -> None:
    events = [
        MaintenanceEvent(MaintenanceKind.OIL_CHANGE, TODAY - timedelta(days=500), 40_000),
        MaintenanceEvent(MaintenanceKind.OIL_CHANGE, TODAY - timedelta(days=30), 70_000),
        MaintenanceEvent(MaintenanceKind.BRAKE_FLUID, TODAY - timedelta(days=10), 71_000),
    ]

    status = status_of(MaintenanceKind.OIL_CHANGE, events, current_mileage_km=71_000)

    assert status.last_performed_on == TODAY - timedelta(days=30)
    assert status.last_mileage_km == 70_000
    assert status.state is MaintenanceState.OK


def test_mileage_rule_without_recorded_mileage_uses_date_only() -> None:
    events = [MaintenanceEvent(MaintenanceKind.TIMING_BELT, TODAY - timedelta(days=100), None)]

    status = status_of(MaintenanceKind.TIMING_BELT, events, current_mileage_km=300_000)

    assert status.due_mileage_km is None
    assert status.state is MaintenanceState.OK
