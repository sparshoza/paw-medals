"""Blob storage for selfie images: in memory for tests and local runs, Cloudflare R2 in prod."""

from typing import TYPE_CHECKING, Protocol

import boto3
from botocore.exceptions import ClientError
from fastapi import Depends

from paw_medals.settings import Settings, get_settings

if TYPE_CHECKING:
    from mypy_boto3_s3 import S3Client


class BlobStore(Protocol):
    def put(self, key: str, data: bytes, content_type: str) -> None: ...

    def get(self, key: str) -> bytes: ...

    def exists(self, key: str) -> bool: ...


class MemoryBlobStore:
    def __init__(self) -> None:
        self._items: dict[str, tuple[bytes, str]] = {}

    def put(self, key: str, data: bytes, content_type: str) -> None:
        self._items[key] = (data, content_type)

    def get(self, key: str) -> bytes:
        return self._items[key][0]

    def exists(self, key: str) -> bool:
        return key in self._items


class R2BlobStore:
    """S3-compatible client; credentials come from the standard AWS_* environment variables."""

    def __init__(self, bucket: str, endpoint: str) -> None:
        self._bucket = bucket
        self._client: S3Client = boto3.client("s3", endpoint_url=endpoint, region_name="auto")

    def put(self, key: str, data: bytes, content_type: str) -> None:
        self._client.put_object(Bucket=self._bucket, Key=key, Body=data, ContentType=content_type)

    def get(self, key: str) -> bytes:
        return self._client.get_object(Bucket=self._bucket, Key=key)["Body"].read()

    def exists(self, key: str) -> bool:
        try:
            self._client.head_object(Bucket=self._bucket, Key=key)
        except ClientError as err:
            if err.response.get("Error", {}).get("Code") in {"404", "NoSuchKey", "NotFound"}:
                return False
            raise
        return True


def blob_store_from_settings(s: Settings) -> BlobStore:
    if s.storage_backend == "r2":
        if not s.r2_endpoint:
            raise ValueError("R2_ENDPOINT is required when STORAGE_BACKEND=r2")
        return R2BlobStore(s.r2_bucket, s.r2_endpoint)
    return MemoryBlobStore()


_STORES: dict[tuple[str, str, str | None], BlobStore] = {}


def get_blob_store(settings: Settings = Depends(get_settings)) -> BlobStore:
    """FastAPI dependency: one store per configuration, so the memory backend keeps its data."""
    key = (settings.storage_backend, settings.r2_bucket, settings.r2_endpoint)
    if key not in _STORES:
        _STORES[key] = blob_store_from_settings(settings)
    return _STORES[key]
