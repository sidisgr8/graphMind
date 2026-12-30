"""arXiv Atom API client."""

import hashlib
import re
import xml.etree.ElementTree as ET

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

_ATOM_NS = {"atom": "http://www.w3.org/2005/Atom", "arxiv": "http://arxiv.org/schemas/atom"}
_WS_RE = re.compile(r"\s+")


class ArxivProvider(ScholarlyProvider):
    name: ProviderName = "arxiv"

    def __init__(self, base_url: str = "https://export.arxiv.org/api/query") -> None:
        self.base_url = base_url

    async def search(
        self, client: httpx.AsyncClient, filters: SearchFilters
    ) -> list[DiscoveredPaper]:
        query_words = [w for w in re.findall(r"[A-Za-z0-9-]+", filters.query) if len(w) >= 2]
        terms = [f"all:{w}" for w in query_words[:6]] if query_words else [f"all:{filters.query}"]
        if filters.author:
            terms.append(f"au:{filters.author}")
        search_query = " AND ".join(terms)

        sort_by = "submittedDate" if filters.sort_by == "recency" else "relevance"
        params: dict[str, str | int] = {
            "search_query": search_query,
            "start": 0,
            "max_results": min(filters.limit_per_provider, 50),
            "sortBy": sort_by,
            "sortOrder": "descending",
        }
        response = await client.get(self.base_url, params=params)
        response.raise_for_status()

        root = ET.fromstring(response.text)
        papers: list[DiscoveredPaper] = []

        for entry in root.findall("atom:entry", _ATOM_NS):
            raw_title = entry.findtext("atom:title", default="", namespaces=_ATOM_NS)
            title = _WS_RE.sub(" ", raw_title).strip()
            if not title:
                continue

            raw_summary = entry.findtext("atom:summary", default="", namespaces=_ATOM_NS)
            abstract = _WS_RE.sub(" ", raw_summary).strip() or None

            raw_id = entry.findtext("atom:id", default="", namespaces=_ATOM_NS)
            arxiv_id = normalize_arxiv_id(raw_id)

            published = entry.findtext("atom:published", default="", namespaces=_ATOM_NS)
            pub_date = published[:10] if len(published) >= 10 else None
            pub_year = int(pub_date[:4]) if pub_date and pub_date[:4].isdigit() else None

            if filters.year_from and pub_year and pub_year < filters.year_from:
                continue
            if filters.year_to and pub_year and pub_year > filters.year_to:
                continue

            authors: list[AuthorInfo] = []
            for author_el in entry.findall("atom:author", _ATOM_NS)[:25]:
                name = _WS_RE.sub(
                    " ", author_el.findtext("atom:name", default="", namespaces=_ATOM_NS)
                ).strip()
                if name:
                    authors.append(AuthorInfo(name=name))

            doi = normalize_doi(entry.findtext("arxiv:doi", default=None, namespaces=_ATOM_NS))

            pdf_url: str | None = None
            for link_el in entry.findall("atom:link", _ATOM_NS):
                if link_el.attrib.get("title") == "pdf" or (
                    link_el.attrib.get("type") == "application/pdf"
                ):
                    pdf_url = link_el.attrib.get("href")
                    break
            if not pdf_url and arxiv_id:
                pdf_url = f"https://arxiv.org/pdf/{arxiv_id}.pdf"

            topics: list[str] = []
            for cat in entry.findall("atom:category", _ATOM_NS)[:6]:
                term = cat.attrib.get("term")
                if term:
                    topics.append(term)

            temp_id = arxiv_id or hashlib.sha1(title.encode("utf-8")).hexdigest()[:16]
            papers.append(
                DiscoveredPaper(
                    temp_id=f"arxiv:{temp_id}",
                    title=title,
                    abstract=abstract,
                    authors=authors,
                    publication_year=pub_year,
                    publication_date=pub_date,
                    venue="arXiv",
                    doi=doi,
                    arxiv_id=arxiv_id,
                    citation_count=None,  # arXiv API does not provide citation counts
                    citation_source=None,
                    is_open_access=True,
                    open_access_pdf_url=pdf_url,
                    external_url=f"https://arxiv.org/abs/{arxiv_id}" if arxiv_id else raw_id,
                    topics=topics,
                    sources=["arxiv"],
                )
            )
        return papers
