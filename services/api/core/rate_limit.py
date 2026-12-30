"""Sliding-window rate limiter with bounded bucket eviction to prevent memory DoS."""

import threading
import time
from collections import defaultdict, deque

from services.api.core.exceptions import RateLimitError


class InMemoryRateLimiter:
    def __init__(self, max_buckets: int = 10_000) -> None:
        self._lock = threading.Lock()
        self._max_buckets = max_buckets
        self._buckets: dict[str, deque[float]] = defaultdict(deque)

    def _evict_stale_unlocked(self, cutoff: float) -> None:
        if len(self._buckets) < self._max_buckets:
            return
        stale_keys = [k for k, q in self._buckets.items() if not q or q[-1] <= cutoff]
        for k in stale_keys:
            self._buckets.pop(k, None)
        # If still over cap under active flood, drop oldest entries
        if len(self._buckets) >= self._max_buckets:
            excess = len(self._buckets) - self._max_buckets + 1
            for k in list(self._buckets.keys())[:excess]:
                self._buckets.pop(k, None)

    def check(self, key: str, limit: int, window_seconds: int = 60) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            self._evict_stale_unlocked(cutoff)
            bucket = self._buckets[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= limit:
                raise RateLimitError()
            bucket.append(now)

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


rate_limiter = InMemoryRateLimiter()
