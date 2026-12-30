"""Tests for multi-provider discovery, dedup, BM25 ranking, caching, import, and library."""

import httpx
import pytest
from fastapi.testclient import TestClient

from services.api.main import app as _unused_import  # noqa: F401
from services.api.routes.discovery import get_discovery_service
from services.retrieval_engine.discovery.arxiv import ArxivProvider
from services.retrieval_engine.discovery.base import (
    normalize_arxiv_id,
    normalize_doi,
    reconstruct_openalex_abstract,
)
from services.retrieval_engine.discovery.cache import DiscoveryCache
from services.retrieval_engine.discovery.dedup import deduplicate_papers
from services.retrieval_engine.discovery.models import AuthorInfo, DiscoveredPaper, SearchFilters
from services.retrieval_engine.discovery.openalex import OpenAlexProvider
from services.retrieval_engine.discovery.ranker import rank_papers
from services.retrieval_engine.discovery.semantic_scholar import SemanticScholarProvider
from services.retrieval_engine.discovery.service import DiscoveryService
from tests.backend.conftest import register_user

OPENALEX_SAMPLE = {
    "results": [
        {
            "id": "https://openalex.org/W123456",
            "display_name": "Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks",
            "doi": "https://doi.org/10.5555/RAG.2020",
            "publication_year": 2020,
            "publication_date": "2020-05-22",
            "cited_by_count": 4200,
            "abstract_inverted_index": {
                "Retrieval": [0],
                "augmented": [1],
                "generation": [2],
                "reduces": [3],
                "hallucinations": [4],
                "in": [5],
                "language": [6],
                "models.": [7],
            },
            "authorships": [
                {
                    "author": {"display_name": "Patrick Lewis", "orcid": None},
                    "institutions": [{"display_name": "Meta AI"}],
                }
            ],
            "primary_location": {
                "source": {"display_name": "NeurIPS"},
                "landing_page_url": "https://proceedings.neurips.cc/rag",
            },
            "open_access": {"is_oa": True, "oa_url": "https://arxiv.org/pdf/2005.11401.pdf"},
            "best_oa_location": {"pdf_url": "https://arxiv.org/pdf/2005.11401.pdf"},
            "topics": [{"display_name": "Natural Language Processing"}],
        },
        {
            "id": "https://openalex.org/W999999",
            "display_name": "Graph-Based Protein Folding",
            "doi": "https://doi.org/10.1000/prot.2024",
            "publication_year": 2024,
            "publication_date": "2024-03-01",
            "cited_by_count": 12,
            "abstract_inverted_index": {"Protein": [0], "structure": [1], "prediction.": [2]},
            "authorships": [{"author": {"display_name": "Jane Doe"}, "institutions": []}],
            "primary_location": {"source": {"display_name": "Nature"}},
            "open_access": {"is_oa": False},
            "topics": [{"display_name": "Structural Biology"}],
        },
    ]
}

ARXIV_SAMPLE = """<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:arxiv="http://arxiv.org/schemas/atom">
  <entry>
    <id>http://arxiv.org/abs/2005.11401v4</id>
    <published>2020-05-22T17:00:00Z</published>
    <title>Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks</title>
    <summary>We combine parametric and non-parametric memory to reduce hallucinations.</summary>
    <author><name>Patrick Lewis</name></author>
    <author><name>Ethan Perez</name></author>
    <arxiv:doi>10.5555/rag.2020</arxiv:doi>
    <category term="cs.CL"/>
    <link title="pdf" href="https://arxiv.org/pdf/2005.11401v4.pdf" type="application/pdf"/>
  </entry>
  <entry>
    <id>http://arxiv.org/abs/2404.16130v1</id>
    <published>2024-04-24T12:00:00Z</published>
    <title>From Local to Global: A Graph RAG Approach to Query-Focused Summarization</title>
    <summary>GraphRAG builds an entity knowledge graph to reduce hallucinations.</summary>
    <author><name>Darren Edge</name></author>
    <category term="cs.CL"/>
    <link title="pdf" href="https://arxiv.org/pdf/2404.16130v1.pdf" type="application/pdf"/>
  </entry>
</feed>
"""


def _mock_transport(request: httpx.Request) -> httpx.Response:
    host = request.url.host
    if "openalex" in host:
        return httpx.Response(200, json=OPENALEX_SAMPLE)
    if "semanticscholar" in host:
        return httpx.Response(429, json={"message": "Rate limit exceeded"})
    if "arxiv" in host:
        return httpx.Response(200, text=ARXIV_SAMPLE)
    return httpx.Response(404)


def test_normalization_and_abstract_reconstruction() -> None:
    assert normalize_doi("https://doi.org/10.1000/XYZ") == "10.1000/xyz"
    assert normalize_arxiv_id("http://arxiv.org/abs/2404.16130v2") == "2404.16130"
    assert (
        reconstruct_openalex_abstract({"Graph": [0], "RAG": [1], "works": [2]})
        == "Graph RAG works"
    )


@pytest.mark.asyncio
async def test_parallel_search_dedup_ranking_and_graceful_429() -> None:
    cache = DiscoveryCache(ttl_seconds=300)
    service = DiscoveryService(
        providers={
            "openalex": OpenAlexProvider(),
            "semantic_scholar": SemanticScholarProvider(),
            "arxiv": ArxivProvider(),
        },
        cache=cache,
        transport=httpx.MockTransport(_mock_transport),
    )

    filters = SearchFilters(query="retrieval augmented generation hallucinations")
    result = await service.search(filters)

    # 2 OpenAlex + 2 arXiv = 4 raw; RAG 2020 merges via DOI into 1 => 3 unique
    assert result.total_raw == 4
    assert result.total_unique == 3
    assert result.cached is False

    status_map = {s.provider: s.status for s in result.provider_statuses}
    assert status_map == {
        "openalex": "ok",
        "semantic_scholar": "rate_limited",
        "arxiv": "ok",
    }

    top = result.results[0]
    assert "Retrieval-Augmented Generation" in top.title
    assert set(top.sources) == {"openalex", "arxiv"}
    assert top.citation_count == 4200
    assert top.citation_source == "openalex"
    assert top.relevance is not None
    assert top.relevance.score > 50.0
    assert any("providers" in r for r in top.relevance.reasons)

    # Second identical call hits cache
    cached_res = await service.search(filters)
    assert cached_res.cached is True
    assert cached_res.total_unique == 3


def test_dedup_merges_fuzzy_title_and_ranker_separates_citations() -> None:
    p1 = DiscoveredPaper(
        temp_id="a",
        title="Adaptive Graph Retrieval for Multi-Hop Question Answering",
        abstract="Short abstract.",
        publication_year=2025,
        authors=[AuthorInfo(name="Alice Smith")],
        citation_count=5,
        citation_source="openalex",
        sources=["openalex"],
    )
    p2 = DiscoveredPaper(
        temp_id="b",
        title="Adaptive Graph Retrieval for Multi-Hop Question Answering!",
        abstract="A much more detailed abstract about adaptive graph retrieval and multi-hop QA.",
        publication_year=2025,
        authors=[AuthorInfo(name="Alice Smith"), AuthorInfo(name="Bob Lee")],
        citation_count=9,
        citation_source="semantic_scholar",
        sources=["semantic_scholar"],
    )
    merged = deduplicate_papers([p1, p2])
    assert len(merged) == 1
    assert merged[0].citation_count == 9
    assert len(merged[0].authors) == 2
    assert merged[0].abstract is not None and "much more detailed" in merged[0].abstract

    ranked = rank_papers(merged, SearchFilters(query="adaptive graph retrieval"))
    assert ranked[0].relevance is not None
    assert ranked[0].relevance.score > 0


def test_discovery_import_library_and_cross_user_isolation(client: TestClient) -> None:
    mock_service = DiscoveryService(
        providers={
            "openalex": OpenAlexProvider(),
            "semantic_scholar": SemanticScholarProvider(),
            "arxiv": ArxivProvider(),
        },
        cache=DiscoveryCache(ttl_seconds=60),
        transport=httpx.MockTransport(_mock_transport),
    )
    client.app.dependency_overrides[get_discovery_service] = lambda: mock_service  # type: ignore[attr-defined]
    try:
        _, alice_headers = register_user(client, email="alice.d@example.edu", full_name="Alice D")

        proj = client.post(
            "/api/v1/projects",
            headers=alice_headers,
            json={"title": "RAG Study"},
        ).json()

        search_res = client.post(
            "/api/v1/discovery/search",
            headers=alice_headers,
            json={"query": "retrieval augmented generation hallucinations"},
        )
        assert search_res.status_code == 200
        papers = search_res.json()["results"]
        assert len(papers) == 3

        # Import top paper into project
        imp1 = client.post(
            "/api/v1/discovery/import",
            headers=alice_headers,
            json={"project_id": proj["id"], "papers": [papers[0]]},
        )
        assert imp1.status_code == 201
        assert imp1.json()["imported_count"] == 1
        entry_id = imp1.json()["items"][0]["library_entry_id"]
        paper_id = imp1.json()["items"][0]["paper_id"]

        # Re-importing the exact same paper into the same project is idempotent
        imp2 = client.post(
            "/api/v1/discovery/import",
            headers=alice_headers,
            json={"project_id": proj["id"], "papers": [papers[0]]},
        )
        assert imp2.status_code == 201
        assert imp2.json()["imported_count"] == 0
        assert imp2.json()["already_present_count"] == 1

        # Bookmark and update reading status
        patched = client.patch(
            f"/api/v1/library/{entry_id}",
            headers=alice_headers,
            json={"is_bookmarked": True, "reading_status": "reading"},
        )
        assert patched.status_code == 200
        assert patched.json()["is_bookmarked"] is True
        assert patched.json()["reading_status"] == "reading"

        # Filter library & verify dashboard count reflects real DB state
        lib = client.get("/api/v1/library?bookmarked=true")
        assert lib.status_code == 200
        assert lib.json()["total"] == 1

        detail = client.get(f"/api/v1/discovery/paper/{paper_id}")
        assert detail.status_code == 200
        assert detail.json()["doi"] == "10.5555/rag.2020"

        summary = client.get("/api/v1/dashboard/summary")
        assert summary.json()["counts"]["papers_collected"] == 1

        # Bob cannot view, modify, or delete Alice's library entry
        client.cookies.clear()
        _, bob_headers = register_user(client, email="bob.d@example.edu", full_name="Bob D")
        assert client.get("/api/v1/library").json()["total"] == 0
        assert (
            client.patch(
                f"/api/v1/library/{entry_id}",
                headers=bob_headers,
                json={"is_bookmarked": False},
            ).status_code
            == 404
        )
        assert (
            client.delete(f"/api/v1/library/{entry_id}", headers=bob_headers).status_code == 404
        )

        # Alice can remove her entry cleanly
        client.cookies.clear()
        login_alice = client.post(
            "/api/v1/auth/login",
            json={"email": "alice.d@example.edu", "password": "StrongPass!23"},
        )
        alice_headers = {"X-CSRF-Token": login_alice.json()["csrf_token"]}
        deleted = client.delete(f"/api/v1/library/{entry_id}", headers=alice_headers)
        assert deleted.status_code == 200
        assert client.get("/api/v1/library").json()["total"] == 0
    finally:
        client.app.dependency_overrides.pop(get_discovery_service, None)  # type: ignore[attr-defined]


def test_ranker_penalizes_clickbait_blog_posts_below_peer_reviewed_papers() -> None:
    from services.retrieval_engine.discovery.models import DiscoveredPaper
    from services.retrieval_engine.discovery.ranker import rank_papers

    blog = DiscoveredPaper(
        temp_id="cr:10.59350/3tqzy-29319",
        title="Hyena Vs Wolf",
        abstract=(
            "Curious to know who would triumph in an epic showdown between a hyena and a wolf? "
            "Look no further, we will examine their attack power."
        ),
        publication_year=2023,
        venue=None,
        doi="10.59350/3tqzy-29319",
        citation_count=0,
        sources=["crossref"],
    )
    real = DiscoveredPaper(
        temp_id="oa:W1234",
        title="Social Dominance and Cooperative Hunting in the Spotted Hyena (Crocuta crocuta)",
        abstract=(
            "We analyze 25 years of field observations of spotted hyena clans to quantify "
            "cooperative hunting strategies, hierarchy transmission, and reproductive fitness "
            "across variable prey densities."
        ),
        publication_year=2021,
        venue="Journal of Mammalogy",
        doi="10.1093/jmammal/test",
        citation_count=184,
        sources=["openalex", "europe_pmc"],
    )

    ranked = rank_papers([blog, real], SearchFilters(query="hyena"))
    assert ranked[0].temp_id == "oa:W1234"
    assert (ranked[0].relevance.score if ranked[0].relevance else 0) > (
        (ranked[1].relevance.score if ranked[1].relevance else 0) + 30
    )
    blog_reasons = ranked[1].relevance.reasons if ranked[1].relevance else []
    assert any("blog" in r.lower() for r in blog_reasons)
