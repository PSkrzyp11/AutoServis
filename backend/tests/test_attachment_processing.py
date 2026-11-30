import uuid
from datetime import timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.time import utc_now
from app.models.chat import AttachmentVariant, MessageAttachment
from app.models.enums import AttachmentStatus
from app.services.attachment_processing import AttachmentProcessor
from app.ws.events import RealtimeEventType, user_channel, workshop_channel
from tests.factories import bearer
from tests.fakes import FakeEventPublisher, FakeObjectStorage
from tests.image_samples import has_location, jpeg_with_location, metadata_keys
from tests.order_helpers import OrderSetup, build_order_setup, check_in

PENDING_TTL = timedelta(hours=1)
PHOTO_REQUEST = {"content_type": "image/jpeg", "size_bytes": 4096, "file_name": "zdjecie.jpg"}


@pytest.fixture
async def setup(client: AsyncClient, db_session: AsyncSession) -> OrderSetup:
    return await build_order_setup(client, db_session)


@pytest.fixture
async def order_id(client: AsyncClient, setup: OrderSetup) -> str:
    return await check_in(client, setup, setup.appointment)


@pytest.fixture
def processor(
    db_session: AsyncSession,
    storage: FakeObjectStorage,
    event_publisher: FakeEventPublisher,
) -> AttachmentProcessor:
    session_factory = async_sessionmaker(
        bind=db_session.bind,
        expire_on_commit=False,
        join_transaction_mode="create_savepoint",
    )
    return AttachmentProcessor(session_factory, storage, event_publisher, PENDING_TTL)


async def request_upload(client: AsyncClient, setup: OrderSetup, order_id: str) -> str:
    response = await client.post(
        f"/api/v1/orders/{order_id}/chat/attachments",
        json=PHOTO_REQUEST,
        headers=bearer(setup.client_token),
    )
    attachment_id: str = response.json()["attachment_id"]
    return attachment_id


async def send_photo(
    client: AsyncClient,
    setup: OrderSetup,
    storage: FakeObjectStorage,
    order_id: str,
    data: bytes,
) -> MessageAttachment:
    attachment_id = await request_upload(client, setup, order_id)
    key = f"orders/{order_id}/attachments/{attachment_id}/{AttachmentVariant.ORIGINAL.value}"
    storage.put(key, data, "image/jpeg")
    response = await client.post(
        f"/api/v1/orders/{order_id}/chat/messages",
        json={"attachment_ids": [attachment_id]},
        headers=bearer(setup.client_token),
    )
    assert response.status_code == 201, response.text
    return MessageAttachment(id=uuid.UUID(attachment_id), order_id=uuid.UUID(order_id))


async def reload(db_session: AsyncSession, attachment_id: uuid.UUID) -> MessageAttachment:
    db_session.expire_all()
    attachment = await db_session.get(MessageAttachment, attachment_id)
    assert attachment is not None
    return attachment


async def test_processes_a_photo_into_clean_web_images(
    *,
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
    order_id: str,
    storage: FakeObjectStorage,
    event_publisher: FakeEventPublisher,
    processor: AttachmentProcessor,
) -> None:
    expected_channels = [
        workshop_channel(setup.workshop.id),
        user_channel(setup.client_user.id),
    ]
    sent = await send_photo(client, setup, storage, order_id, jpeg_with_location(1200, 900))
    event_publisher.published.clear()

    status = await processor.process(sent.id)

    assert status is AttachmentStatus.READY
    attachment = await reload(db_session, sent.id)
    assert (attachment.width, attachment.height) == (1200, 900)
    assert attachment.processed_at is not None
    image = storage.files[sent.storage_key(AttachmentVariant.IMAGE)]
    thumbnail = storage.files[sent.storage_key(AttachmentVariant.THUMBNAIL)]
    assert image.content_type == thumbnail.content_type == "image/webp"
    assert not has_location(image.data)
    assert metadata_keys(image.data) == set()
    assert sent.storage_key(AttachmentVariant.ORIGINAL) not in storage.files
    assert [item.channel for item in event_publisher.published] == expected_channels
    assert {item.event.type for item in event_publisher.published} == {
        RealtimeEventType.CHAT_CHANGED
    }
    assert await processor.process(sent.id) is None


async def test_marks_files_that_are_not_photos_as_failed(
    *,
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
    order_id: str,
    storage: FakeObjectStorage,
    processor: AttachmentProcessor,
) -> None:
    sent = await send_photo(client, setup, storage, order_id, b"<script>alert(1)</script>")

    assert await processor.process(sent.id) is AttachmentStatus.FAILED
    assert (await reload(db_session, sent.id)).status is AttachmentStatus.FAILED
    assert storage.files == {}


async def test_marks_photos_with_a_missing_original_as_failed(
    *,
    client: AsyncClient,
    setup: OrderSetup,
    order_id: str,
    storage: FakeObjectStorage,
    processor: AttachmentProcessor,
) -> None:
    sent = await send_photo(client, setup, storage, order_id, jpeg_with_location(80, 60))
    storage.files.clear()

    assert await processor.process(sent.id) is AttachmentStatus.FAILED


async def test_removes_uploads_that_were_never_sent(
    *,
    client: AsyncClient,
    db_session: AsyncSession,
    setup: OrderSetup,
    order_id: str,
    storage: FakeObjectStorage,
    processor: AttachmentProcessor,
) -> None:
    stale_id = uuid.UUID(await request_upload(client, setup, order_id))
    fresh_id = uuid.UUID(await request_upload(client, setup, order_id))
    sent = await send_photo(client, setup, storage, order_id, jpeg_with_location(40, 40))
    await db_session.execute(
        update(MessageAttachment)
        .where(MessageAttachment.id.in_([stale_id, sent.id]))
        .values(created_at=utc_now() - PENDING_TTL - timedelta(minutes=1))
    )
    await db_session.commit()

    removed = await processor.remove_stale_uploads()

    assert removed == 1
    db_session.expire_all()
    assert await db_session.get(MessageAttachment, stale_id) is None
    assert await db_session.get(MessageAttachment, fresh_id) is not None
    assert await db_session.get(MessageAttachment, sent.id) is not None
    assert storage.deleted == [f"orders/{order_id}/attachments/{stale_id}/original"]
