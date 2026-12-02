from typing import Any

import pytest
import sentry_sdk

from app.core import sentry
from app.core.config import Settings

DSN = "https://public@sentry.example.com/1"


def capture_init(monkeypatch: pytest.MonkeyPatch) -> list[dict[str, Any]]:
    calls: list[dict[str, Any]] = []
    monkeypatch.setattr(sentry_sdk, "init", lambda **options: calls.append(options))
    return calls


def test_sentry_stays_off_without_a_dsn(
    monkeypatch: pytest.MonkeyPatch,
    settings: Settings,
) -> None:
    calls = capture_init(monkeypatch)

    sentry.configure_sentry(settings.model_copy(update={"sentry_dsn": None}))

    assert calls == []


def test_sentry_reports_the_environment_and_release(
    monkeypatch: pytest.MonkeyPatch,
    settings: Settings,
) -> None:
    calls = capture_init(monkeypatch)

    sentry.configure_sentry(
        settings.model_copy(update={"sentry_dsn": DSN, "app_release": "8c41e2f"}),
    )

    assert calls == [
        {
            "dsn": DSN,
            "environment": settings.app_env.value,
            "release": "8c41e2f",
            "traces_sample_rate": sentry.TRACES_SAMPLE_RATE,
        }
    ]
