# GraphMind AI, Retrieval & Multi-Agent Architecture

## 1. Provider-Independent Model Abstraction

All AI invocations flow through typed interfaces in `services/agent_engine/llm/` and `services/retrieval_engine/embeddings/`:

- **`LLMClient` protocol**: `generate_text()`, `generate_structured(schema: type[BaseModel])`, `stream_text()`.
  - Backends: Azure OpenAI (preferred managed option), OpenAI-compatible REST endpoint, Anthropic/Gemini adapters, and optional local endpoint (e.g., Ollama/vLLM).
- **`EmbeddingProvider` protocol**: `embed_texts(texts: list[str]) -> list[list[float]]`, `dimension: int`, `model_name: str`.
  - Backends: Azure OpenAI embeddings, Sentence Transformers (`all-MiniLM-L6-v2` / `BAAI/bge-base-en-v1.5`).
- **`RerankerProvider` protocol**: `rerank(query: str, passages: list[Candidate]) -> list[Candidate]`.
  - Backends: Hugging Face cross-encoder (`cross-encoder/ms-marco-MiniLM-L-6-v2`) with graceful fallback to RRF scores when disabled.

Every invocation returns structured token usage, latency, and estimated USD cost for telemetry.

---

## 2. Document Processing & Chunking Pipeline

1. **Validation**: PDF magic bytes, max size, page limit, SHA-256 duplicate check.
2. **Extraction (`PyMuPDF`)**: Preserve page numbers, headings, reading order, tables, and bounding boxes. Trigger **OCR (`pytesseract` / optional Azure Document Intelligence)** only when extracted text density falls below threshold (`< 50 chars/page`).
3. **Metadata & References**: Combine PDF metadata, optional **GROBID** TEI XML parsing (when running), and deterministic header/reference regex extractors.
4. **Structure-aware chunking**: Target ~450–650 tokens with ~80-token overlap, respecting section boundaries and keeping exact `(page_start, page_end, char_start, char_end)` provenance.
5. **Embedding & indexing**: Batch-embed chunks, upsert to PostgreSQL (`document_chunks`) + Azure AI Search (or local FTS5 + cosine vector index).
6. **Graph construction**: Run structured entity/relationship extraction on paper metadata + key sections, normalize entity names (lowercase canonical keys + alias dictionary), upsert to Neo4j with provenance.

---

## 3. Hybrid Retrieval Engine

Three independent retrievers implement a common `Retriever` interface returning `RetrievedEvidence[]` (`chunk_id`, `paper_id`, `page_start`, `page_end`, `section`, `text`, `source_type`, `score`, `metadata`):

1. **Keyword Retrieval (BM25 / FTS5 / Azure AI Search lexical):** Exact terms, acronyms, dataset names, model versions.
2. **Vector Retrieval:** Dense cosine similarity over chunk embeddings filtered strictly by `owner_id`, optional `project_id`, `paper_id[]`, and `publication_year`.
3. **Graph Retrieval (Neo4j):** Entity-seeded Cypher traversal (1–2 hops, capped at 150 nodes) returning related papers, methods, datasets, findings, and limitations with `evidence_snippet` provenance.

**Fusion & Reranking:**
- Reciprocal Rank Fusion (RRF, `k = 60`) merges BM25 and vector rankings.
- Deduplicate by `chunk_id` and near-identical normalized text hash.
- Optional Cross-Encoder reranking scores top-N candidates (e.g. 40 → 10–15).
- Hard filter drops candidates below configured minimum relevance threshold.

---

## 4. Adaptive GraphRAG Controller

Instead of running expensive GraphRAG on every query, an adaptive router classifies query complexity and logs its decision + rationale in `investigations`:

```mermaid
flowchart TD
    Q["User Query + Scope"] --> Analyze["Analyze Intent, Entities & Hop Count"]
    Analyze --> Route{"Complexity Tier"}
    Route -->|"Simple factual / single-paper lookup"| Basic["Strategy: VECTOR / BASIC"]
    Route -->|"Filtered multi-term / comparison"| Hybrid["Strategy: HYBRID (BM25 + Vector + Rerank)"]
    Route -->|"Multi-hop / cross-paper / lineage / trends"| Graph["Strategy: GRAPHRAG (Hybrid + Neo4j Traversal + Rerank)"]
    Basic --> Check["Evidence Coverage Check"]
    Hybrid --> Check
    Graph --> Check
    Check -->|"Sufficient"| Gen["Grounded Synthesis + Citation Verification"]
    Check -->|"Insufficient & budget left"| Expand["Escalate Strategy / Expand Retrieval (max 1 retry)"]
    Expand --> Check
    Check -->|"Still insufficient"| Abstain["Return Honest Insufficient-Evidence Response"]
    Gen --> Out["Answer + Verified Citations + Strategy Log"]
```

**Deterministic routing heuristics (augmented by optional classifier):**
- Single-paper scope + short factual phrasing → `basic_vector`.
- Named datasets/metrics/methods or explicit keyword overlap cues → `hybrid`.
- Cross-paper relation verbs (*improve upon*, *contradict*, *same datasets*, *authors who worked on*, *lineage*, *limitations identified by later studies*) or `>= 3` entities → `adaptive_graphrag`.

**Logged telemetry per query:** `selected_strategy`, `strategy_rationale`, `candidate_count`, `final_evidence_count`, `escalated`, `retrieval_latency_ms`, `llm_latency_ms`, `prompt_tokens`, `completion_tokens`, `estimated_cost_usd`.

---

## 5. Multi-Agent Research System (LangGraph)

Agents exchange **strict Pydantic models** — never free-form uncontrolled text blobs.

| Agent | Input Model | Output Model | Key Tools / Data |
|---|---|---|---|
| **1. Research Discovery Agent** | `DiscoveryRequest` (topic, question, filters) | `DiscoveryPlan` (expanded queries, provider results, follow-up suggestions) | OpenAlex, Semantic Scholar, arXiv clients, ranker |
| **2. Paper Analysis Agent** | `PaperContentPayload` (sections + chunk map) | `StructuredPaperAnalysis` (10 required fields + citations per field) | Chunk reader, LLM structured output |
| **3. Retrieval Agent** | `RetrievalRequest` (query, scope, budget) | `EvidenceBundle` (ranked passages, graph paths, coverage score, strategy log) | BM25, Vector, Neo4j, Reranker |
| **4. Knowledge Graph Agent** | `ExtractionInput` (paper metadata + chunks) | `GraphDelta` (typed nodes + provenance edges + resolution decisions) | Entity normalizer, Neo4j writer |
| **5. Critical Review Agent** | `DraftClaimSet` + `EvidenceBundle` | `CritiqueReport` (supported/unsupported claims, contradictions, missing citations) | Evidence verifier, contradiction search |
| **6. Research Idea Agent** | `GapAnalysisInput` (collection + graph stats + limitations) | `ResearchOpportunitySet` (gaps + testable hypotheses + novelty caveats) | Aggregated limitations, coverage matrix, LLM |

### LangGraph Orchestration Rules

- Explicit `TypedDict`/Pydantic graph state with checkpointing per `investigation_id`.
- Conditional edges handle retries (max 2 for transient LLM/API failures) and strategy escalation (max 1).
- Human-in-the-loop pause points for: confirming batch paper imports, editing generated literature review sections before final export, and approving any future experiment execution.
- Every node writes a structured row to `agent_execution_logs`.

---

## 6. Evidence & Citation Verification Contract

Before any AI answer, summary, review, or comparison leaves the backend:

1. Extract all citation tokens (`[chunk:<id>]` / `[paper:<id>]`).
2. Verify every token exists in the **actual retrieved `EvidenceBundle`** for the current user's authorized scope.
3. Strip or convert invalid tokens to unverified warnings — never display fabricated titles, authors, DOIs, or page numbers.
4. Distinguish direct quotations (substring-verified against chunk text) from synthesized paraphrase.
5. Set `evidence_status` to `sufficient`, `partial`, or `insufficient`.

---

## 7. Evaluation & Ablation Framework (`tests/evaluation/`)

No accuracy claims may be made until benchmark runs produce actual measured results.

| Area | Metrics | Planned Baselines |
|---|---|---|
| Paper discovery | Precision@K, Recall@K, nDCG@K | Raw API order vs. BM25 vs. hybrid ranker |
| Retrieval | Recall@K, MRR, nDCG@K, Context Relevance | Basic vector RAG vs. hybrid RAG vs. GraphRAG vs. Adaptive GraphRAG |
| QA & Grounding | Answer correctness, citation precision/recall, evidence coverage, unsupported claim rate | Fixed RAG vs. Adaptive GraphRAG + Critical Review Agent |
| Knowledge graph | Entity P/R, Relation P/R, entity resolution accuracy | Rule/metadata baseline vs. LLM structured extraction |
| Agent workflows | Task completion rate, tool-call efficiency, failure rate, latency, tokens, cost/investigation | Single-agent vs. LangGraph multi-agent |
| Research gaps | Human rubric usefulness, evidence accuracy, contradiction coverage | Held-out/subsequent paper validation |
