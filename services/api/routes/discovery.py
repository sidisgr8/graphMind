"""Automatic research paper discovery and import routes."""

import json

from fastapi import APIRouter, Depends, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from services.api.core.config import get_settings
from services.api.core.database import get_db
from services.api.core.exceptions import NotFoundError
from services.api.core.rate_limit import rate_limiter
from services.api.deps import AuthContext, get_auth_context, record_audit_log
from services.api.models.research import PaperAuthor, ProjectPaper, ResearchPaper, ResearchProject
from services.api.schemas.discovery import (
    DiscoveryImportRequest,
    DiscoveryImportResponse,
    DiscoverySearchRequest,
    ImportResultItem,
    PaperAuthorResponse,
    StoredPaperResponse,
)
from services.retrieval_engine.discovery.arxiv import ArxivProvider
from services.retrieval_engine.discovery.base import (
    normalize_arxiv_id,
    normalize_doi,
    normalize_title,
)
from services.retrieval_engine.discovery.cache import DiscoveryCache
from services.retrieval_engine.discovery.crossref import CrossrefProvider
from services.retrieval_engine.discovery.europe_pmc import EuropePMCProvider
from services.retrieval_engine.discovery.models import DiscoverySearchResult, SearchFilters
from services.retrieval_engine.discovery.openalex import OpenAlexProvider
from services.retrieval_engine.discovery.semantic_scholar import SemanticScholarProvider
from services.retrieval_engine.discovery.service import DiscoveryService

router = APIRouter(prefix="/discovery", tags=["discovery"])

_shared_cache = DiscoveryCache()
_shared_cooldowns: dict[str, float] = {}


def get_discovery_service() -> DiscoveryService:
    settings = get_settings()
    _shared_cache.ttl_seconds = settings.discovery_cache_ttl_seconds
    return DiscoveryService(
        providers={
            "openalex": OpenAlexProvider(
                base_url=settings.openalex_api_url,
                mailto=settings.openalex_mailto,
            ),
            "crossref": CrossrefProvider(),
            "europe_pmc": EuropePMCProvider(),
            "semantic_scholar": SemanticScholarProvider(
                base_url=settings.semantic_scholar_api_url,
                api_key=settings.semantic_scholar_api_key,
            ),
            "arxiv": ArxivProvider(base_url=settings.arxiv_api_url),
        },
        timeout_seconds=settings.discovery_timeout_seconds,
        cache=_shared_cache,
        cooldowns=_shared_cooldowns,
    )


def serialize_stored_paper(paper: ResearchPaper) -> StoredPaperResponse:
    topics: list[str] = []
    if paper.topics_json:
        try:
            loaded = json.loads(paper.topics_json)
            if isinstance(loaded, list):
                topics = [str(t) for t in loaded]
        except json.JSONDecodeError:
            topics = []

    ordered_authors = sorted(paper.authors, key=lambda a: a.author_order)
    return StoredPaperResponse(
        id=paper.id,
        title=paper.title,
        abstract=paper.abstract,
        authors=[
            PaperAuthorResponse(
                author_name=a.author_name,
                author_order=a.author_order,
                orcid=a.orcid,
                affiliation=a.affiliation,
            )
            for a in ordered_authors
        ],
        publication_year=paper.publication_year,
        publication_date=paper.publication_date,
        venue=paper.venue,
        doi=paper.canonical_doi,
        openalex_id=paper.openalex_id,
        semantic_scholar_id=paper.semantic_scholar_id,
        arxiv_id=paper.arxiv_id,
        citation_count=paper.citation_count,
        citation_source=paper.citation_source,
        is_open_access=paper.is_open_access,
        open_access_pdf_url=paper.open_access_pdf_url,
        external_url=paper.external_url,
        topics=topics,
        is_private_upload=paper.is_private_upload,
        created_at=paper.created_at,
    )


def _find_existing_canonical_paper(
    db: Session,
    doi: str | None,
    openalex_id: str | None,
    s2_id: str | None,
    arxiv_id: str | None,
    norm_title: str,
    year: int | None,
) -> ResearchPaper | None:
    conditions = []
    if doi:
        conditions.append(ResearchPaper.canonical_doi == doi)
    if openalex_id:
        conditions.append(ResearchPaper.openalex_id == openalex_id)
    if s2_id:
        conditions.append(ResearchPaper.semantic_scholar_id == s2_id)
    if arxiv_id:
        conditions.append(ResearchPaper.arxiv_id == arxiv_id)

    if conditions:
        existing = (
            db.query(ResearchPaper)
            .filter(ResearchPaper.is_private_upload.is_(False), or_(*conditions))
            .first()
        )
        if existing is not None:
            return existing

    if norm_title:
        query = db.query(ResearchPaper).filter(
            ResearchPaper.is_private_upload.is_(False),
            ResearchPaper.normalized_title == norm_title,
        )
        if year is not None:
            query = query.filter(ResearchPaper.publication_year == year)
        return query.first()
    return None


@router.post("/search", response_model=DiscoverySearchResult)
async def search_papers(
    payload: DiscoverySearchRequest,
    auth: AuthContext = Depends(get_auth_context),
    service: DiscoveryService = Depends(get_discovery_service),
) -> DiscoverySearchResult:
    settings = get_settings()
    rate_limiter.check(
        f"discovery:search:{auth.user.id}",
        settings.rate_limit_discovery_per_min,
    )
    filters = SearchFilters(**payload.model_dump())
    return await service.search(filters)


@router.get("/paper/{paper_id}", response_model=StoredPaperResponse)
def get_paper_detail(
    paper_id: str,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> StoredPaperResponse:
    paper = (
        db.query(ResearchPaper)
        .options(joinedload(ResearchPaper.authors))
        .filter(
            ResearchPaper.id == paper_id,
            or_(
                ResearchPaper.is_private_upload.is_(False),
                ResearchPaper.owner_id == auth.user.id,
            ),
        )
        .first()
    )
    if paper is None:
        raise NotFoundError("Research paper not found.")
    return serialize_stored_paper(paper)


@router.post("/import", response_model=DiscoveryImportResponse, status_code=status.HTTP_201_CREATED)
def import_papers(
    payload: DiscoveryImportRequest,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> DiscoveryImportResponse:
    project_id = payload.project_id
    if project_id:
        project = (
            db.query(ResearchProject)
            .filter(ResearchProject.id == project_id, ResearchProject.owner_id == auth.user.id)
            .first()
        )
        if project is None:
            raise NotFoundError("Target research project not found.")

    results: list[ImportResultItem] = []
    imported_count = 0
    already_present_count = 0

    for item in payload.papers:
        doi = normalize_doi(item.doi)
        arxiv_id = normalize_arxiv_id(item.arxiv_id)
        norm_title = normalize_title(item.title)

        paper = _find_existing_canonical_paper(
            db,
            doi=doi,
            openalex_id=item.openalex_id,
            s2_id=item.semantic_scholar_id,
            arxiv_id=arxiv_id,
            norm_title=norm_title,
            year=item.publication_year,
        )

        if paper is None:
            paper = ResearchPaper(
                canonical_doi=doi,
                openalex_id=item.openalex_id,
                semantic_scholar_id=item.semantic_scholar_id,
                arxiv_id=arxiv_id,
                title=item.title.strip()[:600],
                normalized_title=norm_title[:600],
                abstract=item.abstract,
                publication_year=item.publication_year,
                publication_date=item.publication_date,
                venue=item.venue[:300] if item.venue else None,
                citation_count=item.citation_count,
                citation_source=item.citation_source,
                is_open_access=item.is_open_access,
                open_access_pdf_url=item.open_access_pdf_url,
                external_url=item.external_url,
                topics_json=json.dumps(item.topics) if item.topics else None,
                is_private_upload=False,
                owner_id=None,
            )
            db.add(paper)
            db.flush()

            for order, author in enumerate(item.authors[:25]):
                db.add(
                    PaperAuthor(
                        paper_id=paper.id,
                        author_name=author.name[:240],
                        author_order=order,
                        orcid=author.orcid,
                        affiliation=author.affiliation[:300] if author.affiliation else None,
                    )
                )
        else:
            # Fill missing metadata conservatively without clobbering richer values
            if not paper.abstract and item.abstract:
                paper.abstract = item.abstract
            if not paper.canonical_doi and doi:
                paper.canonical_doi = doi
            if not paper.openalex_id and item.openalex_id:
                paper.openalex_id = item.openalex_id
            if not paper.semantic_scholar_id and item.semantic_scholar_id:
                paper.semantic_scholar_id = item.semantic_scholar_id
            if not paper.arxiv_id and arxiv_id:
                paper.arxiv_id = arxiv_id
            if not paper.open_access_pdf_url and item.open_access_pdf_url:
                paper.open_access_pdf_url = item.open_access_pdf_url
                paper.is_open_access = True
            if item.citation_count is not None and (
                paper.citation_count is None or item.citation_count > paper.citation_count
            ):
                paper.citation_count = item.citation_count
                paper.citation_source = item.citation_source

        link_query = db.query(ProjectPaper).filter(
            ProjectPaper.owner_id == auth.user.id,
            ProjectPaper.paper_id == paper.id,
        )
        if project_id is None:
            link_query = link_query.filter(ProjectPaper.project_id.is_(None))
        else:
            link_query = link_query.filter(ProjectPaper.project_id == project_id)

        existing_link = link_query.first()
        if existing_link is not None:
            already_present_count += 1
            results.append(
                ImportResultItem(
                    paper_id=paper.id,
                    library_entry_id=existing_link.id,
                    title=paper.title,
                    status="already_in_library",
                )
            )
            continue

        source_label = payload.import_source or (item.sources[0] if item.sources else "discovery")
        rel_score = item.relevance.score if item.relevance else None
        rel_reasons = json.dumps(item.relevance.reasons) if item.relevance else None

        link = ProjectPaper(
            owner_id=auth.user.id,
            project_id=project_id,
            paper_id=paper.id,
            import_source=source_label[:32],
            relevance_score=rel_score,
            relevance_explanation_json=rel_reasons,
        )
        db.add(link)
        db.flush()
        imported_count += 1
        results.append(
            ImportResultItem(
                paper_id=paper.id,
                library_entry_id=link.id,
                title=paper.title,
                status="imported",
            )
        )

    record_audit_log(
        db,
        action="discovery.papers_imported",
        user_id=auth.user.id,
        resource_type="project" if project_id else "library",
        resource_id=project_id,
        metadata={"imported": imported_count, "already_present": already_present_count},
    )
    db.commit()

    return DiscoveryImportResponse(
        imported_count=imported_count,
        already_present_count=already_present_count,
        items=results,
    )
