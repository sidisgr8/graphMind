"""Europe PMC REST API client (free, zero API key, 43M+ life sciences & medical papers)."""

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


class EuropePMCProvider(ScholarlyProvider):
    name: ProviderName = "europe_pmc"

    def __init__(
        self, base_url: str = "https://www.ebi.ac.uk/europepmc/webservices/rest/search"
    ) -> None:
        self.base_url = base_url

    async def search(
        self, client: httpx.AsyncClient, filters: SearchFilters
    ) -> list[DiscoveredPaper]:
        q_parts = [filters.query]
        if filters.year_from and filters.year_to:
            q_parts.append(f"PUB_YEAR:[{filters.year_from} TO {filters.year_to}]")
        elif filters.year_from:
            q_parts.append(f"PUB_YEAR:[{filters.year_from} TO 2100]")
        elif filters.year_to:
            q_parts.append(f"PUB_YEAR:[1800 TO {filters.year_to}]")
        if filters.open_access_only:
            q_parts.append("OPEN_ACCESS:Y")

        params: dict[str, str | int] = {
            "query": " AND ".join(q_parts),
            "format": "json",
            "pageSize": min(filters.limit_per_provider, 40),
            "resultType": "core",
        }
        if filters.sort_by == "citations":
            params["sort"] = "CITED desc"
        elif filters.sort_by == "recency":
            params["sort"] = "P_PDATE_D desc"

        response = await client.get(self.base_url, params=params)
        response.raise_for_status()
        results = ((response.json().get("resultList") or {}).get("result")) or []

        papers: list[DiscoveredPaper] = []
        for item in results:
            title = _WS_RE.sub(" ", _TAG_RE.sub(" ", str(item.get("title") or ""))).strip()
            if not title:
                continue

            raw_abs = str(item.get("abstractText") or "")
            abstract = _WS_RE.sub(" ", _TAG_RE.sub(" ", raw_abs)).strip() or None
            doi = normalize_doi(item.get("doi"))

            raw_authors = str(item.get("authorString") or "")
            authors = [
                AuthorInfo(name=a.strip())
                for a in raw_authors.split(",")[:25]
                if a.strip()
            ]

            pub_year_raw = item.get("pubYear")
            pub_year = (
                int(pub_year_raw)
                if isinstance(pub_year_raw, (int, str)) and str(pub_year_raw).isdigit()
                else None
            )
            venue = str(item.get("journalTitle") or "").strip() or None
            cite_count = item.get("citedByCount")
            is_oa = str(item.get("isOpenAccess") or "").upper() == "Y"

            pmcid = str(item.get("pmcid") or "").strip()
            pdf_url: str | None = None
            full_urls = ((item.get("fullTextUrlList") or {}).get("fullTextUrl")) or []
            for u in full_urls:
                if isinstance(u, dict) and str(u.get("documentStyle", "")).lower() == "pdf":
                    pdf_url = str(u.get("url") or "").strip() or None
                    if pdf_url:
                        break
            if not pdf_url and pmcid:
                pdf_url = f"https://europepmc.org/articles/{pmcid}?pdf=render"

            external_url = (
                f"https://doi.org/{doi}"
                if doi
                else f"https://europepmc.org/article/{item.get('source', 'MED')}/{item.get('id')}"
            )
            temp_id = (
                str(item.get("id") or "")
                or doi
                or hashlib.sha1(title.encode("utf-8")).hexdigest()[:16]
            )

            papers.append(
                DiscoveredPaper(
                    temp_id=f"epmc:{temp_id}",
                    title=title,
                    abstract=abstract,
                    authors=authors,
                    publication_year=pub_year,
                    publication_date=item.get("firstPublicationDate"),
                    venue=venue,
                    doi=doi,
                    citation_count=int(cite_count) if isinstance(cite_count, int) else None,
                    citation_source="europe_pmc" if isinstance(cite_count, int) else None,
                    is_open_access=is_oa,
                    open_access_pdf_url=pdf_url if is_oa else None,
                    external_url=external_url,
                    topics=[],
                    sources=["europe_pmc"],
                )
            )
        return papers
