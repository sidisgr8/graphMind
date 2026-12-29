"""Thread-safe TTL cache for scholarly discovery queries."""

import hashlib
import json
import threading
import time

from services.retrieval_engine.discovery.models import DiscoverySearchResult, SearchFilters


class DiscoveryCache:
    def __init__(self, ttl_seconds: int = 21600, max_entries: int = 256) -> None:
        self.ttl_seconds = ttl_seconds
        self.max_entries = max_entries
        self._lock = threading.Lock()
        self._store: dict[str, tuple[float, DiscoverySearchResult]] = {}

    @staticmethod
    def build_key(filters: SearchFilters) -> str:
        canonical = filters.model_dump()
        canonical["query"] = canonical["query"].strip().lower()
        canonical["providers"] = sorted(canonical["providers"])
        raw = json.dumps(canonical, sort_keys=True)
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()

    def get(self, key: str) -> DiscoverySearchResult | None:
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key)
            if not entry:
                return None
            expires_at, value = entry
            if expires_at <= now:
                del self._store[key]
                return None
            return value.model_copy(deep=True)

    def set(self, key: str, value: DiscoverySearchResult) -> None:
        if self.ttl_seconds <= 0:
            return
        with self._lock:
            if len(self._store) >= self.max_entries:
                oldest_key = min(self._store, key=lambda k: self._store[k][0])
                del self._store[oldest_key]
            self._store[key] = (time.monotonic() + self.ttl_seconds, value.model_copy(deep=True))

    def clear(self) -> None:
        with self._lock:
            self._store.clear()
