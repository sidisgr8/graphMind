"""OpenAlex Works API client."""

import hashlib

import httpx

from services.retrieval_engine.discovery.base import (
    ScholarlyProvider,
    normalize_doi,
    reconstruct_openalex_abstract,
)
from services.retrieval_engine.discovery.models import (
    AuthorInfo,
    DiscoveredPaper,
    ProviderName,
    SearchFilters,
)


class OpenAlexProvider(ScholarlyProvider):
    name: ProviderName = "openalex"

    def __init__(self, base_url: str = "https://api.openalex.org", mailto: str = "") -> None:
        self.base_url = base_url.rstrip("/")
        self.mailto = mailto.strip()

    async def search(
        self, client: httpx.AsyncClient, filters: SearchFilters
    ) -> list[DiscoveredPaper]:
        filter_parts: list[str] = ["type:article|preprint|review|conference-paper"]
        if filters.year_from and filters.year_to:
            filter_parts.append(f"publication_year:{filters.year_from}-{filters.year_to}")
        elif filters.year_from:
            filter_parts.append(f"publication_year:>{filters.year_from - 1}")
        elif filters.year_to:
            filter_parts.append(f"publication_year:<{filters.year_to + 1}")
        if filters.open_access_only:
            filter_parts.append("is_oa:true")

        params: dict[str, str | int] = {
            "search": filters.query,
            "per-page": filters.limit_per_provider,
            "filter": ",".join(filter_parts),
        }
        if filters.sort_by == "citations":
            params["sort"] = "cited_by_count:desc"
        elif filters.sort_by == "recency":
            params["sort"] = "publication_date:desc"
        if self.mailto:
            params["mailto"] = self.mailto

        response = await client.get(f"{self.base_url}/works", params=params)
        response.raise_for_status()
        payload = response.json()

        papers: list[DiscoveredPaper] = []
        for item in payload.get("results", []):
            title = (item.get("display_name") or item.get("title") or "").strip()
            if not title:
                continue

            oa_id_raw = item.get("id") or ""
            openalex_id = oa_id_raw.rsplit("/", 1)[-1] if oa_id_raw else None
            doi = normalize_doi(item.get("doi"))
            abstract = reconstruct_openalex_abstract(item.get("abstract_inverted_index"))

            authors: list[AuthorInfo] = []
            for authorship in item.get("authorships", [])[:25]:
                author_obj = authorship.get("author") or {}
                name = (author_obj.get("display_name") or "").strip()
                if not name:
                    continue
                institutions = authorship.get("institutions") or []
                affiliation = institutions[0].get("display_name") if institutions else None
                authors.append(
                    AuthorInfo(
                        name=name,
                        orcid=author_obj.get("orcid"),
                        affiliation=affiliation,
                    )
                )

            primary_loc = item.get("primary_location") or {}
            source = primary_loc.get("source") or {}
            venue = source.get("display_name")

            open_access = item.get("open_access") or {}
            best_oa = item.get("best_oa_location") or {}
            pdf_url = best_oa.get("pdf_url") or open_access.get("oa_url")
            is_oa = bool(open_access.get("is_oa"))

            topics = [
                t["display_name"]
                for t in (item.get("topics") or [])[:6]
                if isinstance(t, dict) and t.get("display_name")
            ]
            if not topics:
                topics = [
                    c["display_name"]
                    for c in (item.get("concepts") or [])[:6]
                    if isinstance(c, dict) and c.get("display_name")
                ]

            temp_id = openalex_id or doi or hashlib.sha1(title.encode("utf-8")).hexdigest()[:16]
            external_url = (
                f"https://doi.org/{doi}"
                if doi
                else primary_loc.get("landing_page_url") or oa_id_raw or None
            )

            papers.append(
                DiscoveredPaper(
                    temp_id=f"oa:{temp_id}",
                    title=title,
                    abstract=abstract,
                    authors=authors,
                    publication_year=item.get("publication_year"),
                    publication_date=item.get("publication_date"),
                    venue=venue,
                    doi=doi,
                    openalex_id=openalex_id,
                    citation_count=item.get("cited_by_count"),
                    citation_source="openalex" if item.get("cited_by_count") is not None else None,
                    is_open_access=is_oa,
                    open_access_pdf_url=pdf_url if is_oa else None,
                    external_url=external_url,
                    topics=topics,
                    sources=["openalex"],
                )
            )
        return papers
