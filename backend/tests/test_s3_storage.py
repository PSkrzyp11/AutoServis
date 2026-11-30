import os
import uuid
from collections.abc import AsyncIterator
from contextlib import AsyncExitStack

import httpx
import pytest
from fastapi import status

from app.core.config import Settings
from app.core.storage import ObjectNotFoundError, S3ObjectStorage, open_s3_storage

TEST_BUCKET = "autoservis-test"
ALLOWED_ORIGIN = "http://localhost:3000"
MAX_UPLOAD_BYTES = 1000
EXPIRES_IN_SECONDS = 120

pytestmark = pytest.mark.skipif(
    "S3_ENDPOINT_URL" not in os.environ,
    reason="Needs the S3 compatible storage from docker compose or CI",
)


@pytest.fixture
async def s3_storage(settings: Settings) -> AsyncIterator[S3ObjectStorage]:
    storage_settings = settings.model_copy(
        update={"s3_bucket": TEST_BUCKET, "s3_public_endpoint_url": settings.s3_endpoint_url},
    )
    async with AsyncExitStack() as stack:
        storage = await open_s3_storage(storage_settings, stack)
        await storage.ensure_bucket([ALLOWED_ORIGIN])
        yield storage


async def post_file(url: str, fields: dict[str, str], content: bytes) -> httpx.Response:
    async with httpx.AsyncClient() as http:
        return await http.post(
            url,
            data=fields,
            files={"file": ("photo.jpg", content, fields["Content-Type"])},
        )


async def test_browser_upload_respects_the_signed_policy(s3_storage: S3ObjectStorage) -> None:
    key = f"tests/{uuid.uuid4()}/original"
    upload = await s3_storage.presign_upload(
        key=key,
        content_type="image/jpeg",
        max_bytes=MAX_UPLOAD_BYTES,
        expires_in=EXPIRES_IN_SECONDS,
    )

    too_large = await post_file(upload.url, upload.fields, b"x" * (MAX_UPLOAD_BYTES + 1))
    assert too_large.status_code == status.HTTP_400_BAD_REQUEST
    assert await s3_storage.stat(key) is None

    accepted = await post_file(upload.url, upload.fields, b"photo-bytes")
    assert accepted.status_code in {status.HTTP_200_OK, status.HTTP_204_NO_CONTENT}
    stored = await s3_storage.stat(key)
    assert stored is not None
    assert stored.size == len(b"photo-bytes")
    assert stored.content_type == "image/jpeg"

    tampered = dict(upload.fields)
    tampered["key"] = f"tests/{uuid.uuid4()}/original"
    rejected = await post_file(upload.url, tampered, b"photo-bytes")
    assert rejected.status_code == status.HTTP_403_FORBIDDEN

    await s3_storage.delete([key])


async def test_reads_writes_signs_and_deletes_objects(s3_storage: S3ObjectStorage) -> None:
    key = f"tests/{uuid.uuid4()}/image.webp"
    await s3_storage.write(key=key, data=b"webp-bytes", content_type="image/webp")

    assert await s3_storage.read(key) == b"webp-bytes"
    link = await s3_storage.presign_download(key=key, expires_in=EXPIRES_IN_SECONDS)
    async with httpx.AsyncClient() as http:
        downloaded = await http.get(link)
        preflight = await http.options(
            link.split("?")[0],
            headers={"Origin": ALLOWED_ORIGIN, "Access-Control-Request-Method": "GET"},
        )
    assert downloaded.content == b"webp-bytes"
    assert preflight.headers.get("access-control-allow-origin") == ALLOWED_ORIGIN

    await s3_storage.delete([key])
    assert await s3_storage.stat(key) is None
    with pytest.raises(ObjectNotFoundError):
        await s3_storage.read(key)
