# GraphMind System Architecture

## 1. Purpose and Guiding Principles

GraphMind is an AI-powered research intelligence platform that converts a research topic or collection of scholarly PDFs into a connected, searchable, evidence-verified workspace.

**Guiding principles:**

1. **Modular monolith first:** Separate bounded contexts cleanly inside one Python workspace (`services/`) and one React frontend (`apps/web/`), avoiding premature microservice overhead while preserving clear module boundaries for future extraction.
2. **Deterministic code over agents:** Parsing, deduplication, access control, scoring math, validation, persistence, and export formatting run in deterministic Python. LangGraph agents handle only multi-step reasoning, query formulation, synthesis, critique, and hypothesis generation.
3. **Provenance by construction:** Every chunk, extracted entity, graph edge, summary field, comparison cell, answer sentence, gap, and hypothesis retains source document ID, page/section span, and supporting snippet hash.
4. **Zero-hallucination evidence policy:** No fabricated papers, authors, DOIs, URLs, quotes, or benchmark numbers. Unverified citations are stripped or flagged before display.
5. **User data isolation:** Globally shared scholarly metadata (`scholarly_works`) is strictly separated from private user-uploaded files, chunks, notes, graph projections, chats, and reports (`user_id` + `project_id` scoped at DB, search index, blob path, and graph query layers).
6. **Untrusted content boundary:** PDFs and external API text are treated strictly as untrusted data, isolated in prompt delimiters and validated via strict Pydantic schemas.
7. **Provider independence:** LLM and embedding calls flow through thin protocol interfaces supporting Azure OpenAI (preferred managed provider), OpenAI-compatible endpoints, Anthropic/Gemini adapters, and local Hugging Face / Sentence Transformers models.

---

## 2. Repository Structure

```text
graphmind/
├── apps/
│   └── web/                      # React 18 + TypeScript + Vite + Tailwind + shadcn/ui
│       ├── src/
│       │   ├── components/       # Shared UI & domain components (graph, citation, editor)
│       │   ├── pages/            # Route-level pages (17 screens)
│       │   ├── layouts/          # PublicLayout, AuthLayout, WorkspaceLayout
│       │   ├── hooks/            # TanStack Query & SSE hooks
│       │   ├── services/         # Typed REST/SSE API client layer
│       │   ├── store/            # Zustand lightweight UI/auth/selection state
│       │   ├── types/            # Generated/shared TS contracts mirroring Pydantic
│       │   └── utils/            # Formatting, validation, citation helpers
│       └── package.json
├── services/
│   ├── api/                      # FastAPI application entrypoint & core domain
│   │   ├── core/                 # Config, security, DB, logging, telemetry, exceptions
│   │   ├── routes/               # /api/v1/* routers
│   │   ├── schemas/              # Pydantic v2 request/response DTOs
│   │   ├── middleware/           # Auth, CSRF, rate limit, request ID, error handler
│   │   ├── models/               # SQLAlchemy 2.0 ORM models + Alembic migrations
│   │   ├── workers/              # Celery tasks (PDF, embeddings, graph, reviews, reports)
│   │   └── main.py
│   ├── document_engine/          # PyMuPDF, OCR fallback, GROBID client, chunking, metadata
│   ├── retrieval_engine/         # BM25, vector, hybrid RRF, cross-encoder rerank, adaptive router
│   ├── knowledge_engine/         # Entity/relation extraction, resolution, Neo4j builder & queries
│   ├── agent_engine/             # LangGraph state graphs, 6 specialist agents, prompts, tracing
│   └── report_engine/            # Literature reviews, comparisons, gaps, hypotheses, exporters
├── infrastructure/
│   ├── docker/                   # Dockerfiles (api, worker, web)
│   ├── azure/                    # Azure deployment scripts & runbooks
│   ├── terraform/                # Modular IaC (dev / prod workspaces)
│   └── monitoring/               # Dashboards, alert rules, OTel config
├── tests/
│   ├── frontend/                 # Vitest component tests + Playwright E2E
│   ├── backend/                  # pytest unit/API/auth/DB/worker tests
│   ├── integration/              # End-to-end API + storage + search + graph tests
│   ├── retrieval/                # Discovery & RAG metric harnesses
│   └── evaluation/               # Adaptive GraphRAG & multi-agent ablation suites
├── docs/
│   ├── architecture/
│   ├── api/
│   ├── deployment/
│   └── research/
├── docker-compose.yml
├── .env.example
└── README.md
```

> **Note on Python package naming:** Subdirectories under `services/` use `snake_case` (`document_engine`, `retrieval_engine`, etc.) so they import cleanly as standard Python packages without sys.path hacks.

---

## 3. High-Level System Context

```mermaid
flowchart LR
    User["Researcher (Browser)"] --> Web["React + TS Web App (Vite / Azure Front Door)"]
    Web -->|"HTTPS REST + SSE"| API["FastAPI API Service (Azure Container Apps)"]

    API --> PG["PostgreSQL (App State, Auth, Metadata, Audit)"]
    API --> Redis["Redis (Cache, Rate Limit, Broker, Pub/Sub)"]
    API --> Blob["Azure Blob Storage (PDFs & Exported Reports)"]
    API --> Search["Azure AI Search (Hybrid BM25 + Vector)"]
    API --> Neo4j["Neo4j AuraDB (Research Knowledge Graph)"]

    API -->|"Enqueue jobs"| Redis
    Redis --> Worker["Celery Worker (Doc / AI / Graph / Report)"]
    Worker --> PG
    Worker --> Blob
    Worker --> Search
    Worker --> Neo4j
    Worker --> LLM["LLM & Embedding Provider (Azure OpenAI / Compatible)"]
    API --> LLM

    API --> Scholar["External Scholarly APIs (OpenAlex, Semantic Scholar, arXiv)"]
    Worker --> OCR["OCR / GROBID (Optional Service)"]
    API --> Obs["Azure Monitor / App Insights"]
    Worker --> Obs
```

---

## 4. Module Boundaries & Responsibilities

| Module | Owns | Must NOT Own |
|---|---|---|
| `apps/web` | UI rendering, routing, forms (RHF+Zod), query caching, React Flow visualization, citation deep-links | Business logic, authorization decisions, API keys |
| `services/api` | Auth/session, RBAC, ownership enforcement, CRUD APIs, SSE streaming, job dispatch | Heavy CPU PDF parsing inline inside request handlers |
| `services/document_engine` | PDF validation, text/table/section extraction, OCR fallback, reference parsing, deterministic chunking | Direct HTTP auth, Neo4j writes, LLM chat orchestration |
| `services/retrieval_engine` | BM25 lexical search, vector embedding/search, hybrid fusion (RRF), cross-encoder reranking, adaptive complexity routing, citation mapping | Database schema migrations, raw UI formatting |
| `services/knowledge_engine` | Entity normalization, canonical resolution, Neo4j Cypher builder/queries, subgraph serialization with provenance | Unscoped cross-user graph traversal |
| `services/agent_engine` | LangGraph workflows, 6 typed Pydantic agents, prompt templates, tool wrappers, guardrails, execution trace logging | Direct file I/O without service wrappers, arbitrary code execution |
| `services/report_engine` | Structured literature review assembly, comparison matrices, gap/hypothesis/experiment formatting, PDF/MD/CSV/JSON export | Unverified citations, bypassing review verification checks |

---

## 5. Core Processing Flows

### 5.1 Topic Discovery → Import Flow

```mermaid
sequenceDiagram
    participant U as Researcher
    participant W as React App
    participant A as FastAPI
    participant D as Discovery Service
    participant S as OpenAlex / S2 / arXiv
    participant P as PostgreSQL

    U->>W: Enter topic & filters
    W->>A: POST /api/v1/discovery/search
    A->>D: Normalize query + check rate limits/cache
    par Fan-out with timeouts & circuit breakers
        D->>S: OpenAlex Works API
        D->>S: Semantic Scholar Graph API
        D->>S: arXiv Atom API
    end
    S-->>D: Raw scholarly records
    D->>D: Deduplicate (DOI -> provider ID -> normalized title/year)
    D->>D: Hybrid relevance ranking (BM25 + semantic + recency)
    D-->>A: Ranked results with explainable scores
    A-->>W: Paper list (citations clearly separated from relevance)
    U->>W: Import selected papers to project
    W->>A: POST /api/v1/discovery/import
    A->>P: Upsert scholarly_works + project_papers
    A-->>W: Imported records (+ optional OA PDF ingestion job)
```

### 5.2 PDF Upload → Indexing → Graph Flow

```mermaid
flowchart TD
    Upload["POST /api/v1/library/upload"] --> Validate["Validate MIME, magic bytes, size, SHA-256"]
    Validate --> Store["Store private PDF in Azure Blob (local disk in dev)"]
    Store --> Enqueue["Create paper_files + processing_job (UPLOADED -> QUEUED)"]
    Enqueue --> Extract["Worker: PyMuPDF text/layout/sections + OCR fallback (EXTRACTING)"]
    Extract --> Meta["Extract metadata & references + GROBID if enabled (ANALYSING)"]
    Meta --> Chunk["Structure-aware chunking with page/section spans"]
    Chunk --> Embed["Generate embeddings via configured provider (GENERATING_EMBEDDINGS)"]
    Embed --> Index["Upsert chunks to Azure AI Search / dev hybrid index (INDEXING)"]
    Index --> Graph["Extract entities & relations + provenance -> Neo4j (GRAPH_CONSTRUCTION)"]
    Graph --> Summary["Generate structured paper analysis JSON with source refs"]
    Summary --> Done["Mark COMPLETED + emit SSE status event"]
    Extract -.->|"Recoverable error"| Retry["Retry with backoff or mark FAILED with error code"]
```

---

## 6. Security, Privacy & Prompt-Injection Defense

- **Authentication:** Argon2id password hashing, short-lived JWT access tokens + rotating opaque refresh tokens stored hashed in PostgreSQL, HttpOnly + Secure + SameSite=Lax cookies for browser sessions, double-submit CSRF token for cookie-authenticated mutating requests.
- **OAuth:** Google and Microsoft OAuth 2.0 Authorization Code + PKCE flow via provider abstraction.
- **Authorization:** Every project/library/file/chat/graph/report endpoint verifies `resource.owner_id == current_user.id` (or explicit future workspace membership). Global `scholarly_works` are public metadata only; user PDFs and annotations are never shared across users.
- **Upload Safety:** Verify PDF magic bytes (`%PDF-`), enforce configurable max file size (default 50 MB) and page limit, sanitize filenames, generate UUID blob keys, scan hook interface (ClamAV / Microsoft Defender for Storage in Azure).
- **Prompt Injection Defense:**
  1. Delimit all retrieved passages and PDF text inside explicit untrusted data blocks.
  2. Never grant agents shell, filesystem write, or unrestricted network tools.
  3. Validate all agent outputs strictly against Pydantic schemas.
  4. Verify every emitted citation ID against the retrieved evidence set before returning to the user.
- **Secrets & Audit:** All secrets via env vars locally and Azure Key Vault + Managed Identity in Azure. Security-sensitive actions (login, password reset, upload, deletion, export) logged in structured audit events without sensitive payloads.

---

## 7. Local Development vs. Production Parity

Every external infrastructure dependency sits behind an adapter interface so local development works reliably **with or without Docker**:

| Capability | Production (Azure) | Local Dev (Docker Compose) | Local Dev (No-Docker Fallback) |
|---|---|---|---|
| Database | Azure DB for PostgreSQL Flexible Server | PostgreSQL 16 container | SQLite (WAL mode) via same SQLAlchemy ORM |
| Cache / Queue | Azure Managed Redis | Redis 7 container | In-process FastAPI background runner + memory cache |
| File Storage | Azure Blob Storage (private + SAS) | Azurite container | Local private directory (`./data/storage/`) |
| Search Index | Azure AI Search (hybrid BM25 + vector) | Azure AI Search / local hybrid | Local SQLite FTS5 + NumPy/cosine vector index |
| Knowledge Graph | Neo4j AuraDB | Neo4j 5 container | Optional Neo4j AuraDB free tier or local graph store adapter |
| LLM / Embeddings | Azure OpenAI | Azure OpenAI / OpenAI-compat / HF | Configurable provider or Sentence Transformers local |
| Telemetry | Azure Monitor + App Insights | OTel console/JSON logs | Structured JSON logs (`structlog`) |

> **Critical honesty rule:** Fallback adapters are real, working local engines (real BM25/FTS5, real embeddings, real file storage, real SQL persistence) — never hardcoded mock responses. Integration tests target PostgreSQL/Neo4j/Azure AI Search contracts so parity is enforced continuously.

---

## 8. Key Architectural Trade-offs

1. **Modular monolith over microservices:** Lower operational complexity, faster iteration, atomic DB transactions, easier local debugging. Heavy tasks still isolate cleanly into Celery workers and separate Azure Container Apps at deploy time.
2. **Dual data model (global scholarly metadata vs. user library):** Prevents duplicating OpenAlex/arXiv metadata per user while guaranteeing zero leakage of private uploaded PDFs or user-extracted notes/analyses.
3. **Structured JSON provenance on every AI artifact:** Slightly higher schema maintenance upfront, massively better citation auditability, UI deep-linking, and evaluation fidelity.
4. **Adaptive GraphRAG over always-on GraphRAG:** Avoids paying graph traversal + multi-hop LLM costs on simple factoid queries, while enabling rigorous ablation experiments comparing vector-only, hybrid, GraphRAG, and adaptive modes.
