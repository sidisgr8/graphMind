"""Private file storage abstraction (local disk for dev, Azure Blob Storage for production)."""

import re
from pathlib import Path
from typing import Protocol

_SAFE_SEGMENT_RE = re.compile(r"[^a-zA-Z0-9._-]+")


def sanitize_filename(filename: str) -> str:
    base = Path(filename).name
    cleaned = _SAFE_SEGMENT_RE.sub("_", base).strip("._")
    return (cleaned or "document.pdf")[:180]


class StorageBackend(Protocol):
    backend_name: str

    def put_bytes(self, key: str, data: bytes) -> str:
        """Persist bytes at a private key and return the canonical key."""
        ...

    def get_bytes(self, key: str) -> bytes:
        """Read bytes for a private key."""
        ...

    def delete(self, key: str) -> None:
        """Delete object if present."""
        ...


class LocalPrivateStorage:
    backend_name = "local"

    def __init__(self, root_dir: str = "./data/storage") -> None:
        self.root = Path(root_dir).resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def _resolve(self, key: str) -> Path:
        clean_key = key.lstrip("/\\")
        target = (self.root / clean_key).resolve()
        if self.root not in target.parents and target != self.root:
            raise ValueError("Invalid storage key path traversal attempt.")
        return target

    def put_bytes(self, key: str, data: bytes) -> str:
        target = self._resolve(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        tmp = target.with_suffix(target.suffix + ".tmp")
        tmp.write_bytes(data)
        tmp.replace(target)
        return key.replace("\\", "/")

    def get_bytes(self, key: str) -> bytes:
        target = self._resolve(key)
        if not target.exists():
            raise FileNotFoundError(f"Stored file not found: {key}")
        return target.read_bytes()

    def delete(self, key: str) -> None:
        target = self._resolve(key)
        if target.exists():
            target.unlink()


class AzureBlobStorage:
    """Private Azure Blob Storage backend backed by connection string."""

    backend_name = "azure_blob"

    def __init__(self, connection_string: str, container_name: str = "papers-raw") -> None:
        from azure.storage.blob import BlobServiceClient  # type: ignore[import-not-found]

        self._client = BlobServiceClient.from_connection_string(connection_string)
        self._container = self._client.get_container_client(container_name)
        if not self._container.exists():
            self._container.create_container()

    def put_bytes(self, key: str, data: bytes) -> str:
        clean_key = key.lstrip("/\\").replace("\\", "/")
        blob = self._container.get_blob_client(clean_key)
        blob.upload_blob(data, overwrite=True)
        return clean_key

    def get_bytes(self, key: str) -> bytes:
        clean_key = key.lstrip("/\\").replace("\\", "/")
        blob = self._container.get_blob_client(clean_key)
        return blob.download_blob().readall()

    def delete(self, key: str) -> None:
        clean_key = key.lstrip("/\\").replace("\\", "/")
        blob = self._container.get_blob_client(clean_key)
        if blob.exists():
            blob.delete_blob()


def build_storage_backend(
    backend: str,
    local_root: str = "./data/storage",
    azure_connection_string: str = "",
    azure_container: str = "papers-raw",
) -> StorageBackend:
    if backend == "azure_blob" and azure_connection_string:
        return AzureBlobStorage(
            connection_string=azure_connection_string,
            container_name=azure_container,
        )
    return LocalPrivateStorage(local_root)
