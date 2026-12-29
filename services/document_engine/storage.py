"""Private file storage abstraction (local disk for dev, Azure Blob Storage adapter ready)."""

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
