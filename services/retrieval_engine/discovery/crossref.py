"""Crossref Works REST API client (free, zero API key, 150M+ peer-reviewed DOIs)."""

import hashlib
import re

import httpx

from services.retrieval_engine.discovery.base import ScholarlyProvider, normalize_doi
from services.retrieval_engine.discovery.models import (
    AuthorInfo,
    DiscoveredPaper,
    ProviderName,
    SearchFilters,
)

_TAG_RE = re.compile(r"<[^>]+>")
_WS_RE = re.compile(r"\s+")


class CrossrefProvider(ScholarlyProvider):
    name: ProviderName = "crossref"

    def __init__(self, base_url: str = "https://api.crossref.org/works") -> None:
        self.base_url = base_url

    async def search(
        self, client: httpx.AsyncClient, filters: SearchFilters
    ) -> list[DiscoveredPaper]:
        params: dict[str, str | int] = {
            "query": filters.query,
            "rows": min(filters.limit_per_provider, 40),
            "select": (
                "DOI,title,abstract,author,published,published-print,published-online,"
                "container-title,is-referenced-by-count,URL,subject,type"
            ),
        }
        filter_parts: list[str] = [
            "type:journal-article",
            "type:proceedings-article",
            "type:book-chapter",
            "type:report",
        ]
        # Crossref OR-filters across repeated `type:` entries while excluding blog posts!
        if filters.year_from:
            filter_parts.append(f"from-pub-date:{filters.year_from}")
        if filters.year_to:
            filter_parts.append(f"until-pub-date:{filters.year_to}")
        params["filter"] = ",".join(filter_parts)

        if filters.sort_by == "citations":
            params["sort"] = "is-referenced-by-count"
            params["order"] = "desc"
        elif filters.sort_by == "recency":
            params["sort"] = "published"
            params["order"] = "desc"

        response = await client.get(self.base_url, params=params)
        response.raise_for_status()
        items = (response.json().get("message") or {}).get("items") or []

        papers: list[DiscoveredPaper] = []
        for item in items:
            raw_titles = item.get("title") or []
            title = (raw_titles[0] if raw_titles else "").strip()
            if not title:
                continue

            doi = normalize_doi(item.get("DOI"))
            # Exclude Rogue Scholar blog-post DOIs (10.59350/*) from peer-reviewed results
            if doi and doi.startswith("10.59350/"):
                continue
            item_type = str(item.get("type") or "").lower()
            if item_type in {"posted-content", "peer-review", "component", "dataset"}:
                continue
            raw_abs = item.get("abstract") or ""
            abstract = _WS_RE.sub(" ", _TAG_RE.sub(" ", raw_abs)).strip() or None

            authors: list[AuthorInfo] = []
            for a in (item.get("author") or [])[:25]:
                if not isinstance(a, dict):
                    continue
                given = str(a.get("given") or "").strip()
                family = str(a.get("family") or "").strip()
                full = f"{given} {family}".strip() or str(a.get("name") or "").strip()
                if full:
                    authors.append(AuthorInfo(name=full, orcid=a.get("ORCID")))

            date_obj = (
                item.get("published")
                or item.get("published-print")
                or item.get("published-online")
                or {}
            )
            date_parts = (date_obj.get("date-parts") or [[]])[0]
            pub_year = int(date_parts[0]) if date_parts and isinstance(date_parts[0], int) else None
            pub_date = (
                "-".join(
                    f"{int(p):02d}" if i > 0 else str(int(p))
                    for i, p in enumerate(date_parts)
                )
                if date_parts
                else None
            )

            venues = item.get("container-title") or []
            venue = str(venues[0]).strip() if venues else None
            cite_count = item.get("is-referenced-by-count")
            topics = [str(s).strip() for s in (item.get("subject") or [])[:6] if str(s).strip()]

            temp_id = doi or hashlib.sha1(title.encode("utf-8")).hexdigest()[:16]
            external_url = f"https://doi.org/{doi}" if doi else item.get("URL")

            papers.append(
                DiscoveredPaper(
                    temp_id=f"cr:{temp_id}",
                    title=title,
                    abstract=abstract,
                    authors=authors,
                    publication_year=pub_year,
                    publication_date=pub_date,
                    venue=venue,
                    doi=doi,
                    citation_count=int(cite_count) if isinstance(cite_count, int) else None,
                    citation_source="crossref" if isinstance(cite_count, int) else None,
                    is_open_access=False,
                    open_access_pdf_url=None,
                    external_url=external_url,
                    topics=topics,
                    sources=["crossref"],
                )
            )
        return papers
