# GraphMind

**AI-Powered Research Intelligence, Knowledge Discovery & Agentic GraphRAG Platform**

> *From a research topic to a connected understanding of existing research and potential future research directions.*

## Status

- **Phase 0 — Architecture & Planning:** Complete. See `docs/` for the full blueprint.
- **Phase 1 — Foundation:** Complete (FastAPI + SQLAlchemy/Alembic + Auth/CSRF/Sessions + Projects CRUD + React/TypeScript/Tailwind workspace + Docker Compose + automated tests).
- **Phase 2 — Automatic Research Paper Discovery:** Complete (OpenAlex, Semantic Scholar, and arXiv parallel search, deduplication, explainable BM25/title/recency ranking, caching, idempotent import, Library filtering/bookmarks/reading status, Paper Detail view).
- **Phase 3 — Document Intelligence:** Complete (Multi-file PDF upload with magic-byte validation & SHA-256 dedup, private storage adapter, PyMuPDF text/heading/reference extraction, structure-aware chunking with page/char provenance, hybrid BM25 + vector chunk search, persisted pipeline stages + SSE job events + retry, deterministic extractive 10-field paper analysis, notes & tags CRUD).
- **Phase 4 — Research Assistant & Comparison:** Complete (Provider-independent Azure OpenAI / OpenAI-compatible REST LLM client, untrusted evidence prompt delimiters, strict citation allowlist verifier, grounded Research Chat with honest insufficient-evidence abstention, Paper Comparison matrix with automatic differing-dataset/metric warnings).
- **Phase 5 — Interactive Knowledge Graph:** Complete (Deterministic entity/relation extraction with full provenance, shared entity resolution, SQL-backed owner-scoped graph + optional Neo4j AuraDB Cypher adapter, automatic pipeline sync, multi-hop BFS traversal helper, interactive React Flow explorer with provenance inspector).
- **Phase 6 — Adaptive GraphRAG:** Complete (Complexity router selecting vector vs hybrid vs multi-hop GraphRAG, lightweight reranker, automatic single-step escalation on low coverage, graph path fusion in Research Chat, persisted `investigations` telemetry table).
- **Phase 7 — Multi-Agent Research Orchestration:** Complete (6 typed Pydantic specialist agents — Discovery, Paper Analysis, Retrieval, Knowledge Graph, Critical Review, Research Idea — coordinated workflow orchestrator, persisted `agent_execution_logs` traces, and `/api/v1/agents/*` APIs).
- **Phase 8 — Research Discovery & Exports:** Complete (Automated literature reviews with non-PRISMA disclaimer, research gap explorer, hypothesis workspace with novelty warnings, reproducible experiment planner + Python templates, Reports & PDF/Markdown/CSV/JSON exports — all 17 frontend routes live!).
- **Phase 9 — Evaluation & Benchmarking:** Complete (Exact `Precision@K`, `Recall@K`, `MRR`, `nDCG@K`, `citation_precision`, `unsupported_claim_rate` metrics + runnable 4-way ablation benchmark comparing BM25, Vector, Hybrid, and Adaptive GraphRAG).
- **Phase 10 — Azure Deployment & CI/CD:** Complete (Terraform IaC for Container Apps, ACR, Blob Storage, PostgreSQL, AI Search, Key Vault, Managed Identity RBAC, Monitor/App Insights; GitHub Actions CI + approval-gated OIDC Azure deploy workflow; alert specs & deployment runbook — zero paid resources provisioned).

## Evaluation Benchmark

Run the real 4-strategy ablation benchmark (BM25 vs. Vector vs. Hybrid vs. Adaptive GraphRAG):
```powershell
.\.venv\Scripts\python.exe -m tests.evaluation.benchmark
```

## Quick Start (Local Development — No Docker Required)

1. Copy `.env.example` to `.env` (defaults use SQLite WAL mode at `./data/graphmind.db`).
2. **Backend (FastAPI):**
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r services\api\requirements-dev.txt
   .\.venv\Scripts\alembic.exe upgrade head
   .\.venv\Scripts\uvicorn.exe services.api.main:app --reload --port 8000
   ```
   OpenAPI docs: `http://127.0.0.1:8000/docs`
3. **Frontend (React + Vite):**
   ```powershell
   cd apps\web
   npm install
   npm run dev
   ```
   Workspace UI: `http://localhost:5173`
4. **Tests & Lint:**
   ```powershell
   .\.venv\Scripts\ruff.exe check services tests
   .\.venv\Scripts\python.exe -m pytest -v
   cd apps\web && npm run typecheck && npm run test && npm run build
   ```

## Quick Start (Docker Compose)

```bash
docker compose up --build
```
Starts PostgreSQL 16, Redis 7, Azurite, FastAPI API (`:8000`), and React Web UI (`:3000`). Add `--profile graph` to include Neo4j 5 (`:7474` / `:7687`).

## Architecture Documentation

- [System Architecture](docs/architecture/system-architecture.md)
- [Database & Graph Schemas](docs/architecture/database-schema.md)
- [AI, Retrieval & Multi-Agent Workflows](docs/architecture/ai-workflows.md)
- [REST API Contracts & Frontend Routes](docs/api/api-contracts.md)
- [Azure Deployment & DevOps Plan](docs/deployment/azure-deployment.md)
- [Implementation Milestones & Risk Register](docs/research/milestones.md)

## Planned Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, shadcn/ui, TanStack Query, React Router, Zustand, React Hook Form, Zod, Recharts, React Flow.
- **Backend:** Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic, PostgreSQL, Redis, Celery.
- **AI & Retrieval:** LangChain, LangGraph, Sentence Transformers, BM25, Cross-Encoder reranking, Azure AI Search, Neo4j AuraDB, provider-independent LLM layer (Azure OpenAI preferred).
- **Cloud:** Docker, GitHub Actions, Terraform, Microsoft Azure (Container Apps, ACR, Blob Storage, PostgreSQL, AI Search, Key Vault, Monitor, Front Door).

## Repository Layout

```text
graphmind/
├── apps/web/              # React + TypeScript frontend
├── services/
│   ├── api/               # FastAPI core API, auth, models, workers
│   ├── document_engine/   # PDF parsing, OCR, GROBID, chunking
│   ├── retrieval_engine/  # BM25, vector, hybrid RRF, reranking, adaptive router
│   ├── knowledge_engine/  # Entity/relation extraction, Neo4j graph
│   ├── agent_engine/      # LangGraph multi-agent orchestration & prompts
│   └── report_engine/     # Reviews, comparisons, gaps, hypotheses, exports
├── infrastructure/        # Docker, Azure scripts, Terraform, monitoring
├── tests/                 # Frontend, backend, integration, retrieval, evaluation
└── docs/                  # Architecture, API, deployment, research milestones
```

## License

MIT (or TBD — configure before public release).
