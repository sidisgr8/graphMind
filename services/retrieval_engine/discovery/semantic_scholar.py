"""Semantic Scholar Academic Graph API client."""

import hashlib

import httpx

from services.retrieval_engine.discovery.base import (
    ScholarlyProvider,
    normalize_arxiv_id,
    normalize_doi,
)
from services.retrieval_engine.discovery.models import (
    AuthorInfo,
    DiscoveredPaper,
    ProviderName,
    SearchFilters,
)

_S2_FIELDS = (
    "paperId,title,abstract,year,publicationDate,venue,citationCount,"
    "isOpenAccess,openAccessPdf,authors,externalIds,fieldsOfStudy,url"
)


class SemanticScholarProvider(ScholarlyProvider):
    name: ProviderName = "semantic_scholar"

    def __init__(
        self,
        base_url: str = "https://api.semanticscholar.org/graph/v1",
        api_key: str = "",
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key.strip()

    async def search(
        self, client: httpx.AsyncClient, filters: SearchFilters
    ) -> list[DiscoveredPaper]:
        params: dict[str, str | int] = {
            "query": filters.query,
            "limit": min(filters.limit_per_provider, 50),
            "fields": _S2_FIELDS,
        }
        if filters.year_from and filters.year_to:
            params["year"] = f"{filters.year_from}-{filters.year_to}"
        elif filters.year_from:
            params["year"] = f"{filters.year_from}-"
        elif filters.year_to:
            params["year"] = f"-{filters.year_to}"
        if filters.open_access_only:
            params["openAccessPdf"] = ""

        headers: dict[str, str] = {}
        if self.api_key:
            headers["x-api-key"] = self.api_key

        response = await client.get(
            f"{self.base_url}/paper/search",
            params=params,
            headers=headers,
        )
        response.raise_for_status()
        payload = response.json()

        papers: list[DiscoveredPaper] = []
        for item in payload.get("data", []):
            title = (item.get("title") or "").strip()
            if not title:
                continue

            ext_ids = item.get("externalIds") or {}
            doi = normalize_doi(ext_ids.get("DOI"))
            arxiv_id = normalize_arxiv_id(ext_ids.get("ArXiv"))
            s2_id = item.get("paperId")

            authors = [
                AuthorInfo(name=a["name"].strip())
                for a in (item.get("authors") or [])[:25]
                if isinstance(a, dict) and a.get("name")
            ]
            oa_pdf = item.get("openAccessPdf") or {}
            pdf_url = oa_pdf.get("url") if isinstance(oa_pdf, dict) else None
            is_oa = bool(item.get("isOpenAccess") or pdf_url)

            topics = [
                f for f in (item.get("fieldsOfStudy") or [])[:6] if isinstance(f, str) and f.strip()
            ]
            citation_count = item.get("citationCount")
            temp_id = s2_id or doi or hashlib.sha1(title.encode("utf-8")).hexdigest()[:16]

            papers.append(
                DiscoveredPaper(
                    temp_id=f"s2:{temp_id}",
                    title=title,
                    abstract=(item.get("abstract") or "").strip() or None,
                    authors=authors,
                    publication_year=item.get("year"),
                    publication_date=item.get("publicationDate"),
                    venue=(item.get("venue") or "").strip() or None,
                    doi=doi,
                    semantic_scholar_id=s2_id,
                    arxiv_id=arxiv_id,
                    citation_count=citation_count,
                    citation_source="semantic_scholar" if citation_count is not None else None,
                    is_open_access=is_oa,
                    open_access_pdf_url=pdf_url,
                    external_url=item.get("url") or (f"https://doi.org/{doi}" if doi else None),
                    topics=topics,
                    sources=["semantic_scholar"],
                )
            )
        return papers
