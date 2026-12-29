"""Embedding provider abstraction (Azure OpenAI / OpenAI-compatible / Gemini / local fallback)."""

import math
import re
from collections import Counter
from typing import Protocol

import httpx

_WORD_RE = re.compile(r"[a-z0-9]{2,}")


class EmbeddingProvider(Protocol):
    model_name: str
    dimension: int

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        ...


class HashedNGramEmbeddingProvider:
    """Deterministic zero-dependency L2-normalized vector encoder for local dev without API keys."""

    def __init__(self, dimension: int = 256) -> None:
        self.dimension = dimension
        self.model_name = f"local-signed-hash-{dimension}"

    def _encode_one(self, text: str) -> list[float]:
        tokens = _WORD_RE.findall(text.lower())
        if not tokens:
            return [0.0] * self.dimension
        features = list(tokens)
        features.extend(f"{tokens[i]}_{tokens[i + 1]}" for i in range(len(tokens) - 1))
        counts = Counter(features)

        vec = [0.0] * self.dimension
        for feat, tf in counts.items():
            weight = 1.0 + math.log(tf)
            h = hash(feat)
            bucket = h % self.dimension
            sign = 1.0 if ((h >> 16) & 1) == 0 else -1.0
            vec[bucket] += sign * weight

        norm = math.sqrt(sum(v * v for v in vec))
        if norm > 0:
            vec = [round(v / norm, 6) for v in vec]
        return vec

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        return [self._encode_one(t) for t in texts]


class OpenAICompatibleEmbeddingProvider:
    """REST neural embedding provider for Gemini OpenAI-compat, OpenAI, Together, etc.

    Falls back cleanly to local signed-hash vectors if an API error occurs during a batch.
    """

    def __init__(
        self,
        base_url: str,
        api_key: str,
        model: str,
        timeout_seconds: float = 30.0,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.model_name = model
        self.dimension = 0
        self.timeout_seconds = timeout_seconds
        self._fallback = HashedNGramEmbeddingProvider()

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"

        vectors: list[list[float]] = []
        batch_size = 32
        try:
            with httpx.Client(timeout=self.timeout_seconds) as client:
                for start in range(0, len(texts), batch_size):
                    batch = [t[:4000] for t in texts[start : start + batch_size]]
                    res = client.post(
                        f"{self.base_url}/embeddings",
                        headers=headers,
                        json={"model": self.model_name, "input": batch},
                    )
                    res.raise_for_status()
                    data = res.json()["data"]
                    data.sort(key=lambda item: item.get("index", 0))
                    for item in data:
                        vec = [float(x) for x in item["embedding"]]
                        if self.dimension == 0:
                            self.dimension = len(vec)
                        vectors.append(vec)
            return vectors
        except Exception:
            return self._fallback.embed_texts(texts)


class AzureOpenAIEmbeddingProvider:
    """REST neural embedding provider for Azure OpenAI deployments."""

    def __init__(
        self,
        endpoint: str,
        api_key: str,
        deployment: str,
        api_version: str = "2024-10-21",
        timeout_seconds: float = 30.0,
    ) -> None:
        self.endpoint = endpoint.rstrip("/")
        self.api_key = api_key
        self.deployment = deployment
        self.model_name = f"azure:{deployment}"
        self.api_version = api_version
        self.dimension = 0
        self.timeout_seconds = timeout_seconds
        self._fallback = HashedNGramEmbeddingProvider()

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        url = (
            f"{self.endpoint}/openai/deployments/{self.deployment}/embeddings"
            f"?api-version={self.api_version}"
        )
        headers = {"Content-Type": "application/json", "api-key": self.api_key}
        vectors: list[list[float]] = []
        batch_size = 32
        try:
            with httpx.Client(timeout=self.timeout_seconds) as client:
                for start in range(0, len(texts), batch_size):
                    batch = [t[:4000] for t in texts[start : start + batch_size]]
                    res = client.post(url, headers=headers, json={"input": batch})
                    res.raise_for_status()
                    data = res.json()["data"]
                    data.sort(key=lambda item: item.get("index", 0))
                    for item in data:
                        vec = [float(x) for x in item["embedding"]]
                        if self.dimension == 0:
                            self.dimension = len(vec)
                        vectors.append(vec)
            return vectors
        except Exception:
            return self._fallback.embed_texts(texts)


def build_embedding_provider(
    provider: str = "local",
    model: str = "",
    api_key: str = "",
    base_url: str = "",
    azure_endpoint: str = "",
    azure_api_key: str = "",
    azure_deployment: str = "",
    azure_api_version: str = "2024-10-21",
) -> EmbeddingProvider:
    if provider == "azure_openai" and azure_endpoint and azure_api_key and azure_deployment:
        return AzureOpenAIEmbeddingProvider(
            endpoint=azure_endpoint,
            api_key=azure_api_key,
            deployment=azure_deployment,
            api_version=azure_api_version,
        )
    if provider == "openai_compatible" and base_url and model:
        return OpenAICompatibleEmbeddingProvider(
            base_url=base_url,
            api_key=api_key,
            model=model,
        )
    return HashedNGramEmbeddingProvider()


def cosine_similarity(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b, strict=True))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)
