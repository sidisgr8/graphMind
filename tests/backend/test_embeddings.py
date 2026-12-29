"""Unit tests for API-based neural embedding provider & fallback behavior."""

import httpx

from services.retrieval_engine.indexing.embeddings import (
    OpenAICompatibleEmbeddingProvider,
    build_embedding_provider,
)


def test_build_embedding_provider_defaults_to_local() -> None:
    provider = build_embedding_provider(provider="local")
    vecs = provider.embed_texts(["GraphRAG retrieval"])
    assert len(vecs) == 1
    assert len(vecs[0]) == 256


def test_openai_compatible_embedding_provider_parses_vectors_and_falls_back(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    def _mock_post(self, url, headers=None, json=None):  # type: ignore[no-untyped-def]
        assert str(url).endswith("/embeddings")
        return httpx.Response(
            200,
            json={
                "data": [
                    {"index": 1, "embedding": [0.0, 1.0, 0.0]},
                    {"index": 0, "embedding": [1.0, 0.0, 0.0]},
                ]
            },
            request=httpx.Request("POST", str(url)),
        )

    monkeypatch.setattr(httpx.Client, "post", _mock_post)
    provider = OpenAICompatibleEmbeddingProvider(
        base_url="https://example.test/v1",
        api_key="test-key",
        model="text-embedding-004",
    )
    vecs = provider.embed_texts(["first", "second"])
    assert vecs == [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]]
    assert provider.dimension == 3

    # Verify graceful fallback on API failure
    def _fail_post(self, url, headers=None, json=None):  # type: ignore[no-untyped-def]
        raise httpx.ConnectError("network down")

    monkeypatch.setattr(httpx.Client, "post", _fail_post)
    fallback_vecs = provider.embed_texts(["fallback test"])
    assert len(fallback_vecs[0]) == 256
