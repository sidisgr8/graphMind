"""Shared scholarly provider interface and deterministic normalization utilities."""

import re
from abc import ABC, abstractmethod

import httpx

from services.retrieval_engine.discovery.models import DiscoveredPaper, ProviderName, SearchFilters

_DOI_PREFIX_RE = re.compile(r"^(?:https?://(?:dx\.)?doi\.org/|doi:\s*)", re.IGNORECASE)
_NON_ALNUM_RE = re.compile(r"[^a-z0-9\s]+")
_WS_RE = re.compile(r"\s+")


def normalize_doi(raw: str | None) -> str | None:
    if not raw:
        return None
    cleaned = _DOI_PREFIX_RE.sub("", raw.strip()).lower().strip()
    return cleaned if "/" in cleaned else None


def normalize_title(raw: str) -> str:
    cleaned = _NON_ALNUM_RE.sub(" ", raw.lower())
    return _WS_RE.sub(" ", cleaned).strip()


def normalize_arxiv_id(raw: str | None) -> str | None:
    if not raw:
        return None
    cleaned = raw.strip()
    # Strip full URL prefix if present (e.g. http://arxiv.org/abs/2401.12345v2)
    cleaned = re.sub(r"^https?://arxiv\.org/(?:abs|pdf)/", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\.pdf$", "", cleaned, flags=re.IGNORECASE)
    # Strip version suffix (v1, v2) so versions deduplicate cleanly
    cleaned = re.sub(r"v\d+$", "", cleaned, flags=re.IGNORECASE)
    return cleaned or None


def reconstruct_openalex_abstract(inverted_index: dict[str, list[int]] | None) -> str | None:
    if not inverted_index:
        return None
    positions: dict[int, str] = {}
    for word, indices in inverted_index.items():
        for idx in indices:
            positions[idx] = word
    if not positions:
        return None
    max_pos = max(positions)
    text = " ".join(positions.get(i, "") for i in range(max_pos + 1))
    return _WS_RE.sub(" ", text).strip() or None


class ScholarlyProvider(ABC):
    name: ProviderName

    @abstractmethod
    async def search(
        self, client: httpx.AsyncClient, filters: SearchFilters
    ) -> list[DiscoveredPaper]:
        """Execute a live search against the scholarly provider API."""
