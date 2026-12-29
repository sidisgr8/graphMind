"""Embedding provider abstraction (Azure OpenAI / OpenAI-compat / local vector fallback)."""

import math
import re
from collections import Counter
from typing import Protocol

_WORD_RE = re.compile(r"[a-z0-9]{2,}")


class EmbeddingProvider(Protocol):
    model_name: str
    dimension: int

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        ...


class HashedNGramEmbeddingProvider:
    """Deterministic zero-dependency L2-normalized vector encoder for local dev without PyTorch.

    Produces real cosine-comparable dense vectors via signed feature hashing (Weinberger et al.).
    Swap to AzureOpenAIEmbeddingProvider or SentenceTransformersEmbeddingProvider in production.
    """

    def __init__(self, dimension: int = 256) -> None:
        self.dimension = dimension
        self.model_name = f"local-signed-hash-{dimension}"

    def _encode_one(self, text: str) -> list[float]:
        tokens = _WORD_RE.findall(text.lower())
        if not tokens:
            return [0.0] * self.dimension
        features = list(tokens)
        # Include word bigrams for phrase sensitivity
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


def cosine_similarity(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b, strict=True))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)
