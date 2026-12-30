"""Thin HTTP-based LLM client protocol supporting Azure OpenAI and OpenAI-compatible APIs."""

import asyncio
from dataclasses import dataclass, field
from typing import Protocol

import httpx

_RETRYABLE_STATUS_CODES = {429, 500, 502, 503, 504}
_RETRY_BACKOFF_SECONDS = (0.8, 1.8)


async def _post_json_with_retry(
    url: str,
    headers: dict[str, str],
    payload: dict[str, object],
    timeout_seconds: float,
) -> dict[str, object]:
    """POST JSON with bounded exponential backoff for transient 429/5xx/network blips."""
    last_exc: Exception | None = None
    max_attempts = len(_RETRY_BACKOFF_SECONDS) + 1
    async with httpx.AsyncClient(timeout=timeout_seconds) as client:
        for attempt in range(max_attempts):
            try:
                res = await client.post(url, headers=headers, json=payload)
                if res.status_code in _RETRYABLE_STATUS_CODES and attempt < max_attempts - 1:
                    await asyncio.sleep(_RETRY_BACKOFF_SECONDS[attempt])
                    continue
                res.raise_for_status()
                return res.json()  # type: ignore[no-any-return]
            except (httpx.TimeoutException, httpx.ConnectError) as exc:
                last_exc = exc
                if attempt < max_attempts - 1:
                    await asyncio.sleep(_RETRY_BACKOFF_SECONDS[attempt])
                    continue
                raise
    if last_exc is not None:
        raise last_exc
    raise RuntimeError("LLM request failed after retries")


@dataclass
class LLMResponse:
    text: str
    model: str
    provider: str
    prompt_tokens: int = 0
    completion_tokens: int = 0
    raw_meta: dict[str, object] = field(default_factory=dict)


class LLMClient(Protocol):
    provider_name: str

    async def generate_text(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.2,
        max_tokens: int = 900,
    ) -> LLMResponse:
        ...


class OpenAICompatibleClient:
    """Works with OpenAI, Groq, OpenRouter, Together, vLLM, and Ollama /v1 endpoints."""

    provider_name = "openai_compatible"

    def __init__(
        self,
        base_url: str,
        api_key: str,
        model: str,
        timeout_seconds: float = 45.0,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.model = model
        self.timeout_seconds = timeout_seconds

    async def generate_text(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.2,
        max_tokens: int = 900,
    ) -> LLMResponse:
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        payload = {
            "model": self.model,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        data = await _post_json_with_retry(
            f"{self.base_url}/chat/completions",
            headers=headers,
            payload=payload,
            timeout_seconds=self.timeout_seconds,
        )
        text = data["choices"][0]["message"]["content"]  # type: ignore[index]
        usage = data.get("usage") or {}
        return LLMResponse(
            text=str(text),
            model=self.model,
            provider=self.provider_name,
            prompt_tokens=int(usage.get("prompt_tokens", 0)),  # type: ignore[union-attr]
            completion_tokens=int(usage.get("completion_tokens", 0)),  # type: ignore[union-attr]
        )


class AzureOpenAIClient:
    """Azure OpenAI Chat Completions REST client."""

    provider_name = "azure_openai"

    def __init__(
        self,
        endpoint: str,
        api_key: str,
        deployment: str,
        api_version: str = "2024-10-21",
        timeout_seconds: float = 45.0,
    ) -> None:
        self.endpoint = endpoint.rstrip("/")
        self.api_key = api_key
        self.deployment = deployment
        self.api_version = api_version
        self.timeout_seconds = timeout_seconds

    async def generate_text(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.2,
        max_tokens: int = 900,
    ) -> LLMResponse:
        url = (
            f"{self.endpoint}/openai/deployments/{self.deployment}/chat/completions"
            f"?api-version={self.api_version}"
        )
        headers = {"Content-Type": "application/json", "api-key": self.api_key}
        payload = {
            "temperature": temperature,
            "max_tokens": max_tokens,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        data = await _post_json_with_retry(
            url,
            headers=headers,
            payload=payload,
            timeout_seconds=self.timeout_seconds,
        )
        text = data["choices"][0]["message"]["content"]  # type: ignore[index]
        usage = data.get("usage") or {}
        return LLMResponse(
            text=str(text),
            model=self.deployment,
            provider=self.provider_name,
            prompt_tokens=int(usage.get("prompt_tokens", 0)),  # type: ignore[union-attr]
            completion_tokens=int(usage.get("completion_tokens", 0)),  # type: ignore[union-attr]
        )


def build_llm_client(
    provider: str,
    model: str = "",
    api_key: str = "",
    base_url: str = "",
    azure_endpoint: str = "",
    azure_api_key: str = "",
    azure_deployment: str = "",
    azure_api_version: str = "2024-10-21",
    timeout_seconds: float = 45.0,
) -> LLMClient | None:
    if provider == "azure_openai" and azure_endpoint and azure_api_key and azure_deployment:
        return AzureOpenAIClient(
            endpoint=azure_endpoint,
            api_key=azure_api_key,
            deployment=azure_deployment,
            api_version=azure_api_version,
            timeout_seconds=timeout_seconds,
        )
    if provider == "openai_compatible" and base_url and model:
        return OpenAICompatibleClient(
            base_url=base_url,
            api_key=api_key,
            model=model,
            timeout_seconds=timeout_seconds,
        )
    return None
