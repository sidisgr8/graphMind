"""Orchestrator for parallel scholarly search, graceful degradation, dedup, and ranking."""

import asyncio
import time

import httpx

from services.retrieval_engine.discovery.arxiv import ArxivProvider
from services.retrieval_engine.discovery.base import ScholarlyProvider
from services.retrieval_engine.discovery.cache import DiscoveryCache
from services.retrieval_engine.discovery.dedup import deduplicate_papers
from services.retrieval_engine.discovery.models import (
    DiscoveredPaper,
    DiscoverySearchResult,
    ProviderName,
    ProviderStatus,
    SearchFilters,
)
from services.retrieval_engine.discovery.openalex import OpenAlexProvider
from services.retrieval_engine.discovery.ranker import rank_papers
from services.retrieval_engine.discovery.semantic_scholar import SemanticScholarProvider


class DiscoveryService:
    def __init__(
        self,
        providers: dict[ProviderName, ScholarlyProvider] | None = None,
        timeout_seconds: float = 12.0,
        cache: DiscoveryCache | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.providers: dict[ProviderName, ScholarlyProvider] = providers or {
            "openalex": OpenAlexProvider(),
            "semantic_scholar": SemanticScholarProvider(),
            "arxiv": ArxivProvider(),
        }
        self.timeout_seconds = timeout_seconds
        self.cache = cache if cache is not None else DiscoveryCache()
        self.transport = transport

    async def _run_provider(
        self, client: httpx.AsyncClient, provider: ScholarlyProvider, filters: SearchFilters
    ) -> tuple[list[DiscoveredPaper], ProviderStatus]:
        start = time.perf_counter()
        try:
            papers = await asyncio.wait_for(
                provider.search(client, filters), timeout=self.timeout_seconds
            )
            elapsed = int((time.perf_counter() - start) * 1000)
            return papers, ProviderStatus(
                provider=provider.name,
                status="ok",
                result_count=len(papers),
                latency_ms=elapsed,
            )
        except TimeoutError:
            elapsed = int((time.perf_counter() - start) * 1000)
            return [], ProviderStatus(
                provider=provider.name,
                status="timeout",
                latency_ms=elapsed,
                message=f"Timed out after {self.timeout_seconds:.0f}s.",
            )
        except httpx.HTTPStatusError as exc:
            elapsed = int((time.perf_counter() - start) * 1000)
            if exc.response.status_code == 429:
                return [], ProviderStatus(
                    provider=provider.name,
                    status="rate_limited",
                    latency_ms=elapsed,
                    message="Provider rate limit reached. Try again shortly or add an API key.",
                )
            return [], ProviderStatus(
                provider=provider.name,
                status="error",
                latency_ms=elapsed,
                message=f"HTTP {exc.response.status_code} from provider.",
            )
        except Exception as exc:
            elapsed = int((time.perf_counter() - start) * 1000)
            return [], ProviderStatus(
                provider=provider.name,
                status="error",
                latency_ms=elapsed,
                message=str(exc)[:180] or "Provider request failed.",
            )

    async def search(self, filters: SearchFilters, use_cache: bool = True) -> DiscoverySearchResult:
        cache_key = self.cache.build_key(filters)
        if use_cache:
            cached = self.cache.get(cache_key)
            if cached is not None:
                cached.cached = True
                return cached

        start = time.perf_counter()
        selected = [self.providers[p] for p in filters.providers if p in self.providers]
        headers = {"User-Agent": "GraphMind/0.1 (research intelligence platform)"}

        async with httpx.AsyncClient(
            timeout=self.timeout_seconds,
            follow_redirects=True,
            headers=headers,
            transport=self.transport,
        ) as client:
            outcomes = await asyncio.gather(
                *(self._run_provider(client, provider, filters) for provider in selected)
            )

        raw_papers: list[DiscoveredPaper] = []
        statuses: list[ProviderStatus] = []
        for papers, status in outcomes:
            raw_papers.extend(papers)
            statuses.append(status)

        unique_papers = deduplicate_papers(raw_papers)
        ranked = rank_papers(unique_papers, filters)
        elapsed_ms = int((time.perf_counter() - start) * 1000)

        result = DiscoverySearchResult(
            query=filters.query,
            total_unique=len(ranked),
            total_raw=len(raw_papers),
            cached=False,
            elapsed_ms=elapsed_ms,
            provider_statuses=statuses,
            results=ranked,
        )

        # Cache only when at least one provider succeeded
        if use_cache and any(s.status == "ok" for s in statuses):
            self.cache.set(cache_key, result)

        return result
