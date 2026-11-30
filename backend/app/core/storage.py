from collections.abc import Sequence
from contextlib import AsyncExitStack
from dataclasses import dataclass
from typing import TYPE_CHECKING, Protocol

from aiobotocore.config import AioConfig
from aiobotocore.session import get_session
from botocore.exceptions import ClientError

from app.core.config import Settings
from app.core.logging import get_logger

if TYPE_CHECKING:
    from aiobotocore.session import ClientCreatorContext
    from types_aiobotocore_s3 import S3Client

MISSING_OBJECT_CODES = frozenset({"404", "NoSuchKey", "NotFound"})
MISSING_BUCKET_CODES = frozenset({"404", "NoSuchBucket", "NotFound"})
CORS_METHODS = ["GET", "POST"]
CORS_MAX_AGE_SECONDS = 600
MINIMUM_UPLOAD_BYTES = 1

logger = get_logger()


class ObjectNotFoundError(Exception):
    pass


@dataclass(frozen=True)
class PresignedUpload:
    url: str
    fields: dict[str, str]


@dataclass(frozen=True)
class StoredObject:
    size: int
    content_type: str


class ObjectStorage(Protocol):
    async def presign_upload(
        self,
        *,
        key: str,
        content_type: str,
        max_bytes: int,
        expires_in: int,
    ) -> PresignedUpload: ...

    async def presign_download(
        self,
        *,
        key: str,
        expires_in: int,
        download_name: str | None = None,
    ) -> str: ...

    async def stat(self, key: str) -> StoredObject | None: ...

    async def read(self, key: str) -> bytes: ...

    async def write(self, *, key: str, data: bytes, content_type: str) -> None: ...

    async def delete(self, keys: Sequence[str]) -> None: ...


def error_code(error: ClientError) -> str:
    return str(error.response.get("Error", {}).get("Code", ""))


class S3ObjectStorage:
    def __init__(self, client: "S3Client", public_client: "S3Client", bucket: str) -> None:
        self._client = client
        self._public_client = public_client
        self._bucket = bucket

    async def presign_upload(
        self,
        *,
        key: str,
        content_type: str,
        max_bytes: int,
        expires_in: int,
    ) -> PresignedUpload:
        presigned = await self._public_client.generate_presigned_post(
            Bucket=self._bucket,
            Key=key,
            Fields={"Content-Type": content_type},
            Conditions=[
                {"Content-Type": content_type},
                ["content-length-range", MINIMUM_UPLOAD_BYTES, max_bytes],
            ],
            ExpiresIn=expires_in,
        )
        fields = {name: str(value) for name, value in presigned["fields"].items()}
        return PresignedUpload(url=presigned["url"], fields=fields)

    async def presign_download(
        self,
        *,
        key: str,
        expires_in: int,
        download_name: str | None = None,
    ) -> str:
        if download_name is None:
            return await self._public_client.generate_presigned_url(
                "get_object",
                Params={"Bucket": self._bucket, "Key": key},
                ExpiresIn=expires_in,
            )
        return await self._public_client.generate_presigned_url(
            "get_object",
            Params={
                "Bucket": self._bucket,
                "Key": key,
                "ResponseContentDisposition": f'attachment; filename="{download_name}"',
            },
            ExpiresIn=expires_in,
        )

    async def stat(self, key: str) -> StoredObject | None:
        try:
            response = await self._client.head_object(Bucket=self._bucket, Key=key)
        except ClientError as error:
            if error_code(error) in MISSING_OBJECT_CODES:
                return None
            raise
        return StoredObject(
            size=response["ContentLength"],
            content_type=response.get("ContentType", ""),
        )

    async def read(self, key: str) -> bytes:
        try:
            response = await self._client.get_object(Bucket=self._bucket, Key=key)
        except ClientError as error:
            if error_code(error) in MISSING_OBJECT_CODES:
                raise ObjectNotFoundError(key) from error
            raise
        async with response["Body"] as stream:
            return await stream.read()

    async def write(self, *, key: str, data: bytes, content_type: str) -> None:
        await self._client.put_object(
            Bucket=self._bucket,
            Key=key,
            Body=data,
            ContentType=content_type,
        )

    async def delete(self, keys: Sequence[str]) -> None:
        if not keys:
            return
        await self._client.delete_objects(
            Bucket=self._bucket,
            Delete={"Objects": [{"Key": key} for key in keys], "Quiet": True},
        )

    async def ensure_bucket(self, allowed_origins: Sequence[str]) -> None:
        try:
            await self._client.head_bucket(Bucket=self._bucket)
        except ClientError as error:
            if error_code(error) not in MISSING_BUCKET_CODES:
                raise
            await self._client.create_bucket(Bucket=self._bucket)
            logger.info("storage_bucket_created", bucket=self._bucket)
        await self._client.put_bucket_cors(
            Bucket=self._bucket,
            CORSConfiguration={
                "CORSRules": [
                    {
                        "AllowedOrigins": list(allowed_origins),
                        "AllowedMethods": CORS_METHODS,
                        "AllowedHeaders": ["*"],
                        "MaxAgeSeconds": CORS_MAX_AGE_SECONDS,
                    }
                ]
            },
        )


def _create_client(settings: Settings, endpoint_url: str) -> "ClientCreatorContext[S3Client]":
    return get_session().create_client(
        "s3",
        endpoint_url=endpoint_url,
        region_name=settings.s3_region,
        aws_access_key_id=settings.s3_access_key_id,
        aws_secret_access_key=settings.s3_secret_access_key.get_secret_value(),
        config=AioConfig(signature_version="s3v4", s3={"addressing_style": "path"}),
    )


async def open_s3_storage(settings: Settings, stack: AsyncExitStack) -> S3ObjectStorage:
    client = await stack.enter_async_context(
        _create_client(settings, settings.s3_endpoint_url),
    )
    public_client = await stack.enter_async_context(
        _create_client(settings, settings.s3_public_endpoint_url),
    )
    return S3ObjectStorage(client, public_client, settings.s3_bucket)
