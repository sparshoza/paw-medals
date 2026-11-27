import boto3
import pytest
from moto import mock_aws

from paw_medals.settings import Settings
from paw_medals.storage.blobs import MemoryBlobStore, R2BlobStore, blob_store_from_settings


def _settings(**over: str) -> Settings:
    base = {
        "database_url": "postgresql://unused",
        "jwt_secret": "x" * 40,
        "storage_backend": "memory",
        "r2_bucket": "b",
        "client_hash_salt": "s",
    }
    return Settings(**{**base, **over})  # type: ignore[arg-type]


def test_empty_r2_endpoint_env_becomes_none(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("R2_ENDPOINT", "")
    assert Settings(  # type: ignore[call-arg]
        database_url="u", jwt_secret="j", storage_backend="memory", r2_bucket="b",
        client_hash_salt="s",
    ).r2_endpoint is None  # fmt: skip


def test_memory_store_round_trip() -> None:
    store = blob_store_from_settings(_settings())
    assert isinstance(store, MemoryBlobStore)
    store.put("a/b.png", b"data", "image/png")
    assert store.get("a/b.png") == b"data"


def test_r2_store_round_trip(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "test")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "test")
    with mock_aws():
        boto3.client("s3", region_name="us-east-1").create_bucket(Bucket="paw-test")
        store = R2BlobStore("paw-test", "https://s3.us-east-1.amazonaws.com")
        store.put("k.png", b"png-bytes", "image/png")
        assert store.get("k.png") == b"png-bytes"


def test_r2_backend_without_endpoint_fails_fast() -> None:
    with pytest.raises(ValueError, match="R2_ENDPOINT"):
        blob_store_from_settings(_settings(storage_backend="r2"))


def test_exists_reports_presence(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "test")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "test")
    with mock_aws():
        boto3.client("s3", region_name="us-east-1").create_bucket(Bucket="paw-test")
        store = R2BlobStore("paw-test", "https://s3.us-east-1.amazonaws.com")
        assert not store.exists("k.png")
        store.put("k.png", b"x", "image/png")
        assert store.exists("k.png")
