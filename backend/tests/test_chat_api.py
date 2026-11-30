import uuid
from typing import Any

import pytest
from fastapi import status
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.models.chat import AttachmentVariant, MessageAttachment
from app.models.enums import NotificationType, UserRole
from app.models.notification import Notification
from app.services.chat_service import MAX_PENDING_UPLOADS_PER_ORDER
from app.ws.events import RealtimeEventType, user_channel, workshop_channel
from tests.factories import assign_member, bearer, create_user, create_workshop, login
from tests.fakes import FakeEventPublisher, FakeObjectStorage, FakeTaskQueue
from tests.image_samples import jpeg_with_location
from tests.order_helpers import OrderSetup, build_order_setup, check_in, move

PHOTO_REQUEST = {"content_type": "image/jpeg", "size_bytes": 2048, "file_name": "tarcze.jpg"}


@pytest.fixture
async def setup(client: AsyncClient, db_session: AsyncSession) -> OrderSetup:
    return await build_order_setup(client, db_session)


@pytest.fixture
async def order_id(client: AsyncClient, setup: OrderSetup) -> str:
    return await check_in(client, setup, setup.appointment)


def client_chat(order_id: str) -> str:
    return f"/api/v1/orders/{order_id}/chat"


def staff_chat(setup: OrderSetup, order_id: str) -> str:
    return f"{setup.orders_url}/{order_id}/chat"


async def send(client: AsyncClient, url: str, token: str, payload: dict[str, Any]) -> Any:
    response = await client.post(f"{url}/messages", json=payload, headers=bearer(token))
    assert response.status_code == status.HTTP_201_CREATED, response.text
    return response.json()


async def upload_photo(
    client: AsyncClient,
    storage: FakeObjectStorage,
    url: str,
    token: str,
) -> str:
    response = await client.post(f"{url}/attachments", json=PHOTO_REQUEST, headers=bearer(token))
    assert response.status_code == status.HTTP_201_CREATED, response.text
    body = response.json()
    storage.put(body["upload"]["fields"]["key"], jpeg_with_location(64, 48), "image/jpeg")
    attachment_id: str = body["attachment_id"]
    return attachment_id


async def chat_notifications(db_session: AsyncSession, user_id: uuid.UUID) -> list[Notification]:
    result = await db_session.execute(
        select(Notification).where(
            Notification.user_id == user_id,
            Notification.type == NotificationType.ORDER_MESSAGE,
        )
    )
    return list(result.scalars().all())


async def test_client_and_workshop_exchange_messages(
    *,
    client: AsyncClient,
    setup: OrderSetup,
    order_id: str,
    event_publisher: FakeEventPublisher,
) -> None:
    event_publisher.published.clear()
    sent = await send(client, client_chat(order_id), setup.client_token, {"body": "  Kiedy?  "})

    assert sent["body"] == "Kiedy?"
    assert sent["is_own"] is True
    assert sent["sent_by_client"] is True
    chat_events = [
        item.channel
        for item in event_publisher.published
        if item.event.type is RealtimeEventType.CHAT_CHANGED
    ]
    assert chat_events == [
        workshop_channel(setup.workshop.id),
        user_channel(setup.client_user.id),
    ]

    await send(
        client,
        staff_chat(setup, order_id),
        setup.mechanic_token,
        {"body": "Jutro do 14:00."},
    )
    response = await client.get(staff_chat(setup, order_id), headers=bearer(setup.manager_token))

    assert response.status_code == status.HTTP_200_OK
    page = response.json()
    assert [item["body"] for item in page["items"]] == ["Kiedy?", "Jutro do 14:00."]
    assert page["items"][0]["author"]["full_name"] == setup.client_user.full_name
    assert [item["is_own"] for item in page["items"]] == [False, False]
    assert page["unread_count"] == 2
    assert page["can_write"] is True
    assert page["has_more"] is False


async def test_new_messages_notify_once_until_read(
    *,
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
    order_id: str,
) -> None:
    for body in ("Dzień dobry", "Czy auto gotowe?"):
        await send(client, client_chat(order_id), setup.client_token, {"body": body})

    manager_alerts = await chat_notifications(db_session, setup.manager.id)
    assert len(manager_alerts) == 1
    assert manager_alerts[0].payload["for_staff"] is True
    listed = await client.get("/api/v1/notifications", headers=bearer(setup.manager_token))
    chat_alert = next(item for item in listed.json()["items"] if item["type"] == "ORDER_MESSAGE")
    assert chat_alert["payload"]["author"] == setup.client_user.full_name
    assert chat_alert["payload"]["order_id"] == order_id
    assert await chat_notifications(db_session, setup.mechanic.id) == []

    response = await client.post(
        f"{staff_chat(setup, order_id)}/read",
        headers=bearer(setup.manager_token),
    )
    assert response.status_code == status.HTTP_204_NO_CONTENT
    await db_session.refresh(manager_alerts[0])
    assert manager_alerts[0].read_at is not None
    page = await client.get(staff_chat(setup, order_id), headers=bearer(setup.manager_token))
    assert page.json()["unread_count"] == 0

    await send(client, client_chat(order_id), setup.client_token, {"body": "Halo?"})
    assert len(await chat_notifications(db_session, setup.manager.id)) == 2


async def test_staff_messages_notify_the_client_and_assigned_mechanic_gets_client_messages(
    *,
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
    order_id: str,
) -> None:
    await client.post(
        f"{setup.orders_url}/{order_id}/claim",
        headers=bearer(setup.mechanic_token),
    )
    await send(client, staff_chat(setup, order_id), setup.manager_token, {"body": "Wycena"})
    await send(client, client_chat(order_id), setup.client_token, {"body": "Dziękuję"})

    client_alerts = await chat_notifications(db_session, setup.client_user.id)
    assert [alert.payload["for_staff"] for alert in client_alerts] == [False]
    assert len(await chat_notifications(db_session, setup.mechanic.id)) == 1
    assert await chat_notifications(db_session, setup.manager.id) == []


async def test_photo_upload_is_prepared_with_a_size_limited_policy(
    *,
    client: AsyncClient,
    setup: OrderSetup,
    order_id: str,
    settings: Settings,
    storage: FakeObjectStorage,
) -> None:
    response = await client.post(
        f"{client_chat(order_id)}/attachments",
        json=PHOTO_REQUEST,
        headers=bearer(setup.client_token),
    )

    assert response.status_code == status.HTTP_201_CREATED
    body = response.json()
    assert body["max_bytes"] == settings.attachment_max_bytes
    assert body["expires_in_seconds"] == settings.attachment_upload_ttl_seconds
    policy = storage.upload_policies[0]
    assert policy.key == f"orders/{order_id}/attachments/{body['attachment_id']}/original"
    assert policy.content_type == "image/jpeg"
    assert policy.max_bytes == settings.attachment_max_bytes


async def test_rejects_uploads_that_are_too_large_or_of_other_types(
    *,
    client: AsyncClient,
    setup: OrderSetup,
    order_id: str,
    settings: Settings,
) -> None:
    url = f"{client_chat(order_id)}/attachments"
    too_large = await client.post(
        url,
        json={**PHOTO_REQUEST, "size_bytes": settings.attachment_max_bytes + 1},
        headers=bearer(setup.client_token),
    )
    wrong_type = await client.post(
        url,
        json={**PHOTO_REQUEST, "content_type": "application/pdf"},
        headers=bearer(setup.client_token),
    )

    assert too_large.status_code == status.HTTP_413_CONTENT_TOO_LARGE
    assert too_large.json()["error"]["code"] == "ATTACHMENT_TOO_LARGE"
    assert wrong_type.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT


async def test_sending_photos_queues_processing_and_hides_links_until_ready(
    *,
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
    order_id: str,
    storage: FakeObjectStorage,
    task_queue: FakeTaskQueue,
) -> None:
    url = staff_chat(setup, order_id)
    first = await upload_photo(client, storage, url, setup.mechanic_token)
    second = await upload_photo(client, storage, url, setup.mechanic_token)

    sent = await send(client, url, setup.mechanic_token, {"attachment_ids": [second, first]})

    assert sent["body"] is None
    assert [item["id"] for item in sent["attachments"]] == [second, first]
    assert {item["status"] for item in sent["attachments"]} == {"PROCESSING"}
    assert {item["image_url"] for item in sent["attachments"]} == {None}
    assert task_queue.attachments == [uuid.UUID(second), uuid.UUID(first)]

    attachment = await db_session.get(MessageAttachment, uuid.UUID(first))
    assert attachment is not None
    attachment.status = attachment.status.READY
    await db_session.commit()
    page = await client.get(client_chat(order_id), headers=bearer(setup.client_token))
    photo = next(item for item in page.json()["items"][0]["attachments"] if item["id"] == first)
    assert photo["status"] == "READY"
    assert attachment.storage_key(AttachmentVariant.THUMBNAIL) in photo["thumbnail_url"]
    assert attachment.storage_key(AttachmentVariant.IMAGE) in photo["image_url"]


async def test_photos_must_be_uploaded_by_the_author_and_sent_once(
    *,
    client: AsyncClient,
    setup: OrderSetup,
    order_id: str,
    storage: FakeObjectStorage,
) -> None:
    url = staff_chat(setup, order_id)
    pending = await client.post(
        f"{url}/attachments",
        json=PHOTO_REQUEST,
        headers=bearer(setup.mechanic_token),
    )
    pending_id = pending.json()["attachment_id"]

    not_uploaded = await client.post(
        f"{url}/messages",
        json={"attachment_ids": [pending_id]},
        headers=bearer(setup.mechanic_token),
    )
    assert not_uploaded.status_code == status.HTTP_409_CONFLICT
    assert not_uploaded.json()["error"]["code"] == "ATTACHMENT_NOT_UPLOADED"

    uploaded = await upload_photo(client, storage, url, setup.mechanic_token)
    foreign = await client.post(
        f"{url}/messages",
        json={"attachment_ids": [uploaded]},
        headers=bearer(setup.manager_token),
    )
    assert foreign.json()["error"]["code"] == "ATTACHMENT_NOT_AVAILABLE"

    await send(client, url, setup.mechanic_token, {"attachment_ids": [uploaded]})
    again = await client.post(
        f"{url}/messages",
        json={"attachment_ids": [uploaded]},
        headers=bearer(setup.mechanic_token),
    )
    assert again.json()["error"]["code"] == "ATTACHMENT_NOT_AVAILABLE"


async def test_limits_unsent_uploads_per_person(
    *,
    client: AsyncClient,
    setup: OrderSetup,
    order_id: str,
) -> None:
    url = f"{client_chat(order_id)}/attachments"
    for _ in range(MAX_PENDING_UPLOADS_PER_ORDER):
        response = await client.post(url, json=PHOTO_REQUEST, headers=bearer(setup.client_token))
        assert response.status_code == status.HTTP_201_CREATED

    blocked = await client.post(url, json=PHOTO_REQUEST, headers=bearer(setup.client_token))

    assert blocked.json()["error"]["code"] == "ATTACHMENT_LIMIT_REACHED"


@pytest.mark.parametrize(
    "payload",
    [
        pytest.param({}, id="empty"),
        pytest.param({"body": "   "}, id="blank"),
        pytest.param({"body": "x" * 2001}, id="too-long"),
        pytest.param(
            {"attachment_ids": [str(uuid.uuid4()) for _ in range(6)]},
            id="too-many-photos",
        ),
    ],
)
async def test_validates_message_content(
    *,
    client: AsyncClient,
    setup: OrderSetup,
    order_id: str,
    payload: dict[str, Any],
) -> None:
    response = await client.post(
        f"{client_chat(order_id)}/messages",
        json=payload,
        headers=bearer(setup.client_token),
    )

    assert response.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT


async def test_pages_older_messages_backwards(
    *,
    client: AsyncClient,
    setup: OrderSetup,
    order_id: str,
) -> None:
    url = client_chat(order_id)
    for number in range(1, 6):
        await send(client, url, setup.client_token, {"body": f"Wiadomość {number}"})

    latest = (await client.get(url, params={"limit": 2}, headers=bearer(setup.client_token))).json()
    older = (
        await client.get(
            url,
            params={"limit": 2, "before": latest["items"][0]["id"]},
            headers=bearer(setup.client_token),
        )
    ).json()

    assert [item["body"] for item in latest["items"]] == ["Wiadomość 4", "Wiadomość 5"]
    assert latest["has_more"] is True
    assert [item["body"] for item in older["items"]] == ["Wiadomość 2", "Wiadomość 3"]
    assert latest["unread_count"] == 0

    unknown = await client.get(
        url,
        params={"before": str(uuid.uuid4())},
        headers=bearer(setup.client_token),
    )
    assert unknown.status_code == status.HTTP_404_NOT_FOUND


async def test_closed_orders_keep_a_read_only_chat(
    *,
    client: AsyncClient,
    setup: OrderSetup,
    order_id: str,
) -> None:
    await send(client, client_chat(order_id), setup.client_token, {"body": "Proszę anulować"})
    cancelled = await move(
        client,
        setup,
        order_id,
        setup.manager_token,
        ("CANCELLED", "RECEIVED"),
    )
    assert cancelled.status_code == status.HTTP_200_OK

    page = await client.get(client_chat(order_id), headers=bearer(setup.client_token))
    blocked = await client.post(
        f"{client_chat(order_id)}/messages",
        json={"body": "Jeszcze jedno"},
        headers=bearer(setup.client_token),
    )
    upload = await client.post(
        f"{client_chat(order_id)}/attachments",
        json=PHOTO_REQUEST,
        headers=bearer(setup.client_token),
    )

    assert page.json()["can_write"] is False
    assert len(page.json()["items"]) == 1
    assert blocked.json()["error"]["code"] == "ORDER_CLOSED"
    assert upload.json()["error"]["code"] == "ORDER_CLOSED"


async def test_only_the_order_owner_and_its_workshop_can_read_the_chat(
    *,
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
    order_id: str,
) -> None:
    stranger = await create_user(db_session, email="obcy.klient@example.com")
    other_workshop = await create_workshop(db_session, name="Serwis Wola")
    outsider = await create_user(
        db_session,
        email="kierownik.wola@example.com",
        role=UserRole.MANAGER,
    )
    await assign_member(db_session, other_workshop, outsider)
    stranger_token = await login(client, stranger.email)
    outsider_token = await login(client, outsider.email)

    as_stranger = await client.get(client_chat(order_id), headers=bearer(stranger_token))
    as_staff_on_client_route = await client.get(
        client_chat(order_id),
        headers=bearer(setup.manager_token),
    )
    as_outsider = await client.get(staff_chat(setup, order_id), headers=bearer(outsider_token))
    through_own_workshop = await client.get(
        f"/api/v1/workshops/{other_workshop.id}/orders/{order_id}/chat",
        headers=bearer(outsider_token),
    )
    as_client_on_staff_route = await client.get(
        staff_chat(setup, order_id),
        headers=bearer(setup.client_token),
    )

    assert as_stranger.status_code == status.HTTP_404_NOT_FOUND
    assert as_staff_on_client_route.status_code == status.HTTP_404_NOT_FOUND
    assert as_outsider.status_code == status.HTTP_403_FORBIDDEN
    assert through_own_workshop.status_code == status.HTTP_404_NOT_FOUND
    assert as_client_on_staff_route.status_code == status.HTTP_403_FORBIDDEN
