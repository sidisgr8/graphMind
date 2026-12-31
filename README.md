# GraphMind

**AI-Powered Research Intelligence, Knowledge Discovery & Adaptive GraphRAG Platform**

> *From a research topic to a connected understanding of existing literature and defensible future research directions.*

[![CI](https://github.com/sidisgr8/graphMind/actions/workflows/ci.yml/badge.svg)](https://github.com/sidisgr8/graphMind/actions/workflows/ci.yml)
[![Publish Image](https://github.com/sidisgr8/graphMind/actions/workflows/publish-image.yml/badge.svg)](https://github.com/sidisgr8/graphMind/actions/workflows/publish-image.yml)
[![Live Demo](https://img.shields.io/badge/Live-Azure%20Container%20Apps-1C3D5A)](https://graphmind-app.ashyflower-d6225beb.centralindia.azurecontainerapps.io)

**Live deployment:** https://graphmind-app.ashyflower-d6225beb.centralindia.azurecontainerapps.io

GraphMind is a full-stack research workspace built for students, PhD scholars, independent researchers, and R&D teams. Rather than acting as a generic PDF chatbot, it unifies parallel scholarly discovery, private document ingestion, an editable knowledge graph, evidence-grounded multi-hop retrieval, and structured synthesis into one auditable platform.

---

## Table of Contents

- [Key Capabilities](#key-capabilities)
- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Repository Layout](#repository-layout)
- [Local Development](#local-development)
- [Docker Compose](#docker-compose)
- [Environment Configuration](#environment-configuration)
- [API Overview](#api-overview)
- [Security & Academic Integrity](#security--academic-integrity)
- [Testing & Evaluation](#testing--evaluation)
- [Deployment (Azure)](#deployment-azure)
- [Documentation](#documentation)
- [License](#license)

---

## Key Capabilities

| Area | What GraphMind Does |
| :--- | :--- |
| **Paper Discovery** | Parallel search across **OpenAlex**, **Crossref**, **Europe PMC**, **Semantic Scholar**, and **arXiv** with DOI/title deduplication, response caching, and explainable quality-weighted BM25F relevance ranking. |
| **Document Intelligence** | Multi-file PDF upload with magic-byte validation, SHA-256 deduplication, private storage (`local` or Azure Blob), PyMuPDF text/section/reference extraction, provenance-preserving chunking, and 10-field structured paper analysis. |
| **Research Library** | Owner-scoped library with search, topic/author/year filters, project organization, bookmarks, reading statuses, notes, tags, and live SSE processing status updates with retry support. |
| **Interactive Knowledge Graph** | Editable React Flow explorer with **4 collision-free auto layouts** (`Tree`, `Flow`, `Radial`, `Network`), drag-and-persist positions, horizontal card resizing, full-text expansion, manual nodes/edges/notes, Undo (`Ctrl+Z`), full-screen mode, and rebuild preservation. Optional Neo4j AuraDB adapter. |
| **Adaptive GraphRAG Chat** | Complexity router chooses lexical/vector, hybrid RRF, or multi-hop graph traversal based on the question, enforces untrusted-document prompt delimiters, verifies citations against an allowlist (`[S#]`), and abstains honestly when evidence is insufficient. |
| **Multi-Agent Deep Audit** | Six typed Pydantic specialist agents (Discovery, Paper Analysis, Retrieval, Knowledge Graph, Critical Review, Research Idea) orchestrated into multi-step investigations with human-readable briefs and expandable execution traces. |
| **Synthesis & Discovery Pipeline** | Draft **Literature Reviews** (explicitly labeled as non-PRISMA), side-by-side **Paper Comparison** matrices (warning on mismatched datasets/metrics), **Research Gaps**, editable **Hypotheses**, and **Study Planner** protocols with Python templates. |
| **Reports & Exports** | Downloadable academic reports in **PDF**, **Markdown**, **CSV** (formula-injection safe), and **JSON**. |
| **Workspace UX** | Collapsible desktop push sidebar + mobile slide-over drawer, top-right account menu with instant sign-out feedback, split-screen editorial auth pages, contextual tips, and a dynamic 10-step cross-page walkthrough pointing directly to live controls. |

---

## Architecture

GraphMind is structured as a **modular monorepo** with clean separation between UI, API/auth, document ingestion, retrieval, knowledge graph, multi-agent orchestration, and reporting.

```mermaid
flowchart TD
    Web["React + TypeScript SPA (Vite / Tailwind / React Flow)"]
    API["FastAPI REST + SSE API"]
    Auth["Auth, OAuth 2.0, CSRF, Rate Limiter"]
    Disc["Scholarly Discovery (5 APIs + Dedup + BM25F)"]
    Doc["Document Engine (PyMuPDF + Chunking + Analysis)"]
    Ret["Retrieval Engine (BM25 + Vector + Hybrid + Adaptive Router)"]
    KG["Knowledge Engine (Extraction + Graph Builder + Queries)"]
    Ag["Agent Engine (6 Typed Agents + Grounding Verifier)"]
    Rep["Report Engine (Reviews, Compare, Gaps, Exports)"]

    PG[("PostgreSQL (Neon / Local SQLite)")]
    Blob[("Azure Blob Storage / Local FS")]
    Neo[("Optional Neo4j AuraDB / Azure AI Search")]
    LLM["Provider-Independent LLM & Embeddings"]

    Web --> API
    API --> Auth
    API --> Disc
    API --> Doc
    API --> Ret
    API --> KG
    API --> Ag
    API --> Rep

    Doc --> Blob
    Doc --> PG
    Ret --> PG
    Ret --> Neo
    Ret --> LLM
    KG --> PG
    KG --> Neo
    Ag --> Ret
    Ag --> KG
    Ag --> LLM
    Rep --> PG
```

---

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite 6, Tailwind CSS, TanStack Query, React Router 6, Zustand, React Hook Form, Zod, React Flow (`@xyflow/react` v13), Lucide React
- **Backend:** Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic, `httpx`, PyMuPDF, `dnspython`
- **Data & Storage:** PostgreSQL (Neon in student deployment; SQLite WAL supported for zero-Docker local dev), Azure Blob Storage (or local filesystem), optional Neo4j AuraDB, Redis/Celery
- **AI & Retrieval:** Provider-independent LLM/embedding abstraction (Azure OpenAI, OpenAI-compatible endpoints such as Gemini, or deterministic extractive fallback), hybrid BM25 + vector search, cross-paper graph traversal, strict citation allowlist verification
- **Testing & Quality:** `pytest`, `ruff`, `tsc --noEmit`, `vitest`, Testing Library, runnable 4-strategy retrieval ablation benchmark
- **DevOps & Cloud:** Docker, Docker Compose, GitHub Actions (CI + GHCR immutable SHA image publishing + OIDC Azure deploy workflow), Terraform IaC, Azure Container Apps, Azure Container Registry, Azure Key Vault, Azure Monitor / Application Insights

---

## Repository Layout

```text
graphMind/
├── apps/
│   └── web/                      # React + TypeScript + Vite SPA
│       └── src/
│           ├── components/       # UI primitives, BrandMark, ProductTour, LandingDemoGraph, graph/
│           ├── layouts/          # AuthLayout (split-screen), WorkspaceLayout (push sidebar, account menu)
│           ├── pages/            # 20 route pages (Landing, Auth, Dashboard, Discover, Graph, Chat, etc.)
│           ├── services/         # Typed REST/SSE API client
│           ├── store/            # Zustand auth session store
│           └── __tests__/        # Vitest unit & component tests
├── services/
│   ├── api/                      # FastAPI app, routes, schemas, models, middleware, Alembic migrations
│   ├── document_engine/          # Validation, storage adapters, PyMuPDF extractor, chunker, analyzer
│   ├── retrieval_engine/         # 5 scholarly API clients, dedup, BM25F ranker, indexing, adaptive RAG
│   ├── knowledge_engine/         # Entity/relation extraction, graph builder, queries, Neo4j adapter
│   ├── agent_engine/             # LLM clients, grounding verifier, 6 specialist agents, workflows
│   └── report_engine/            # Literature reviews, comparisons, experiment planner, PDF/MD/CSV/JSON exports
├── infrastructure/
│   ├── azure/                    # Azure for Students deploy script
│   ├── docker/                   # api, web, fullstack Dockerfiles + nginx config
│   ├── monitoring/               # Azure Monitor alert specifications
│   └── terraform/                # IaC for full Azure production topology
├── tests/
│   ├── backend/                  # 13 pytest suites (auth, discovery, docs, graph, RAG, agents, phase 8)
│   └── evaluation/               # Retrieval & grounding benchmark runner
├── docs/                         # Architecture, DB schema, API contracts, runbook, milestones
├── .github/workflows/            # ci.yml, publish-image.yml, deploy-azure.yml
├── docker-compose.yml            # Local multi-service stack
└── .env.example                  # Documented environment template
```

---

## Local Development

Zero-Docker setup works out of the box using SQLite WAL mode and local file storage.

### Prerequisites

- **Python** 3.12+
- **Node.js** 20+ and `npm`

### 1. Configure Environment

```powershell
Copy-Item .env.example .env
```

The defaults run locally with `DATABASE_URL=sqlite:///./data/graphmind.db`, `STORAGE_BACKEND=local`, and `EMAIL_BACKEND=console`.

### 2. Backend (FastAPI)

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r services\api\requirements-dev.txt
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\uvicorn.exe services.api.main:app --reload --port 8000
```

- API base: `http://127.0.0.1:8000`
- Interactive OpenAPI docs: `http://127.0.0.1:8000/docs`

### 3. Frontend (React + Vite)

```powershell
Set-Location apps\web
npm install
npm run dev
```

- Workspace UI: `http://localhost:5173`

*(On macOS/Linux, substitute `.venv/bin/python`, `.venv/bin/alembic`, and `.venv/bin/uvicorn`.)*

---

## Docker Compose

```bash
docker compose up --build
```

Starts PostgreSQL 16, Redis 7, Azurite, FastAPI (`:8000`), and the React frontend (`:3000`). To also launch Neo4j 5 (`:7474` / `:7687`):

```bash
docker compose --profile graph up --build
```

---

## Environment Configuration

All secrets are supplied strictly via environment variables (never committed). See [`.env.example`](.env.example) for the complete list.

| Category | Key Variables | Notes |
| :--- | :--- | :--- |
| **Core & Security** | `APP_ENV`, `JWT_SECRET_KEY`, `CSRF_SECRET_KEY`, `COOKIE_SECURE`, `CORS_ORIGINS`, `FRONTEND_URL` | Production fails closed if default secrets are used. |
| **Database & Storage** | `DATABASE_URL`, `STORAGE_BACKEND`, `AZURE_STORAGE_CONNECTION_STRING`, `AZURE_STORAGE_CONTAINER_RAW` | Supports SQLite locally and PostgreSQL (incl. Neon) + Azure Blob Storage in prod. |
| **LLM & Embeddings** | `LLM_PROVIDER`, `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`, `EMBEDDING_PROVIDER`, `EMBEDDING_BASE_URL`, `EMBEDDING_MODEL` | Supports `azure_openai`, `openai_compatible`, or `none` (verified extractive fallback). |
| **Email Delivery** | `EMAIL_BACKEND`, `RESEND_API_KEY`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `EMAIL_FROM` | Supports `console`, `resend` (HTTPS API), or `smtp` (STARTTLS/SSL) for verification & password reset. |
| **OAuth 2.0** | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `OAUTH_REDIRECT_BASE_URL` | Enables one-click Google sign-in with single-use `HttpOnly` CSRF state cookies. |
| **Scholarly APIs** | `OPENALEX_MAILTO`, `SEMANTIC_SCHOLAR_API_KEY` | Optional polite-pool email / key to improve provider rate limits. |
| **Optional Backends** | `NEO4J_URI`, `AZURE_SEARCH_ENDPOINT`, `REDIS_URL`, `APPLICATIONINSIGHTS_CONNECTION_STRING` | Plug in managed Neo4j AuraDB, Azure AI Search, Redis, or App Insights. |

---

## API Overview

All REST endpoints are versioned under `/api/v1` and documented via OpenAPI (`/docs`).

| Route Module | Prefix / Purpose |
| :--- | :--- |
| `auth.py` | Registration, login/logout, token refresh, email verification/resend, forgot/reset password, session listing/revocation, Google OAuth 2.0 |
| `users.py` | Profile, research preferences, account deletion |
| `dashboard.py` | Workspace counts and recent projects summary |
| `projects.py` | Research project CRUD and paper membership |
| `discovery.py` | Multi-provider scholarly search, paper lookup, idempotent import |
| `documents.py` | Multi-file PDF upload, SSE processing stream, retries, chunk inspection |
| `library.py` | Library filtering, bookmarks, reading status, structured paper analysis, notes, tags |
| `chat.py` | Grounded Adaptive GraphRAG chat sessions and messages with `[S#]` citations |
| `comparisons.py` | Side-by-side paper comparison matrices with dataset/metric mismatch warnings |
| `graph.py` | Owner-scoped graph queries, ego-network focus, manual node/edge CRUD, batch positions, rebuild |
| `agents.py` | Multi-step Deep Audit investigations and execution trace logs |
| `research_outputs.py` | Literature reviews, research gaps, hypotheses, experiment plans, report generation & exports |
| `health.py` | Liveness and readiness probes |

---

## Security & Academic Integrity

- **Authentication & Sessions:** Password hashing with Argon2/bcrypt, strong password policy (8–128 chars, mixed case, digit, special char, common-weak blocklist), DNS MX & disposable-domain email validation, mandatory email verification when live email is enabled in production, `HttpOnly` cookies, CSRF protection, and session revocation.
- **Hardened HTTP & Input Handling:** `CSP`, `HSTS`, `Permissions-Policy`, and `COOP` headers; bounded in-memory rate limiting (including per-email password-reset throttling); magic-byte PDF verification with bounded read size; CRLF email header sanitization; CSV formula-injection neutralization; safe `http/https` URL validation; redacted secrets/tokens in logs.
- **Tenant Isolation:** Every uploaded PDF, chunk, graph node, project, chat thread, and report is scoped to its owning user across API and database layers.
- **Prompt-Injection Defense:** Retrieved abstracts and PDF content are wrapped as untrusted data delimiters and never treated as instructions.
- **Verifiable Citations Only:** Answers restrict citations to retrieved source allowlists and abstain when supporting evidence is insufficient. Draft literature reviews are explicitly marked as non-PRISMA syntheses.

---

## Testing & Evaluation

### Backend Lint & Tests

```powershell
.\.venv\Scripts\ruff.exe check services tests
.\.venv\Scripts\python.exe -m pytest -v
```

Test suites cover auth/OAuth, projects, discovery, document processing, embeddings, chat & comparison, knowledge graph CRUD & rebuild preservation, adaptive RAG, multi-agent workflows, phase 8 synthesis/exports, dashboard, health, and evaluation metrics.

### Frontend Typecheck, Tests & Build

```powershell
Set-Location apps\web
npx tsc --noEmit
npx vitest run
npm run build
```

### Retrieval Ablation Benchmark

Compare BM25, Vector, Hybrid RRF, and Adaptive GraphRAG using `Precision@K`, `Recall@K`, `MRR`, `nDCG@K`, `citation_precision`, and `unsupported_claim_rate`:

```powershell
.\.venv\Scripts\python.exe -m tests.evaluation.benchmark
```

---

## Deployment (Azure)

### Continuous Integration & Container Registry

Every push to `main` triggers:
1. [`ci.yml`](.github/workflows/ci.yml) — runs `ruff`, `pytest`, `tsc --noEmit`, `vitest`, and Vite production build.
2. [`publish-image.yml`](.github/workflows/publish-image.yml) — builds `infrastructure/docker/fullstack.Dockerfile` (single container serving both the built React SPA and FastAPI API) and publishes immutable SHA tags to GHCR (`ghcr.io/sidisgr8/graphmind:<commit-sha>`).

### Live Rollout (Azure Container Apps — Student / Consumption Tier)

Deploy any green commit by its immutable 40-character SHA:

```powershell
az containerapp update `
  -g rg-graphmind-student `
  -n graphmind-app `
  --image ghcr.io/sidisgr8/graphmind:<40-char-commit-sha> `
  --output none
```

The live student setup runs on Azure Container Apps (Consumption, scale-to-zero `min=0, max=1`), Azure Blob Storage for private PDFs, and external free-tier Neon PostgreSQL (migrations execute automatically on startup).

For a full enterprise Azure deployment (ACR, Managed PostgreSQL, AI Search, Key Vault, Managed Identity RBAC, Monitor/Application Insights), see `infrastructure/terraform/` and [`docs/deployment/azure-deployment.md`](docs/deployment/azure-deployment.md).

---

## Documentation

- [System Architecture](docs/architecture/system-architecture.md)
- [Database & Graph Schemas](docs/architecture/database-schema.md)
- [AI, Retrieval & Multi-Agent Workflows](docs/architecture/ai-workflows.md)
- [REST API Contracts & Frontend Routes](docs/api/api-contracts.md)
- [Azure Deployment & DevOps Plan](docs/deployment/azure-deployment.md)
- [Operations Runbook](docs/deployment/runbook.md)
- [Implementation Milestones & Risk Register](docs/research/milestones.md)

---

## License

MIT — see or add a `LICENSE` file before distributing externally.
