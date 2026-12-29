# GraphMind Implementation Milestones & Risk Register

## 1. Phase Roadmap (0 → 10)

| Phase | Scope | Core Deliverable | Status |
|---|---|---|---|
| **0** | Architecture & planning | System, DB/Graph, API, AI, Azure docs + repo scaffold | **Current (Complete in this turn)** |
| **1** | Foundation | Monorepo, FastAPI + SQLAlchemy/Alembic + Auth + Projects + React/Vite/Tailwind + Dashboard + Docker Compose | Next |
| **2** | Paper discovery | OpenAlex, Semantic Scholar, arXiv integrations, dedup, hybrid ranker, Discover UI | Planned |
| **3** | Document intelligence | PDF upload, PyMuPDF + OCR hook, chunking, embeddings, search index, 10-field summaries | Planned |
| **4** | Research assistant | Chat UI, basic RAG, strict citation verification, library search, paper comparison | Planned |
| **5** | Knowledge graph | Entity/relation extraction, Neo4j builder & queries, React Flow explorer | Planned |
| **6** | Advanced GraphRAG | BM25 + vector + graph retrieval, cross-encoder reranking, adaptive router, multi-hop QA | Planned |
| **7** | Multi-agent intelligence | LangGraph orchestration + 6 typed specialist agents + traces + checkpoints | Planned |
| **8** | Research discovery | Automated literature reviews, research gaps, hypotheses, experiment planner, exports | Planned |
| **9** | Evaluation | Benchmark datasets, baselines, retrieval/QA/KG/agent metrics, ablation reports | Planned |
| **10** | Azure deployment | Dockerfiles, Terraform, GitHub Actions, monitoring, security audit, smoke tests | Planned |

---

## 2. Phase 1 Detailed Implementation Brief

Before writing Phase 1 code, this is the exact plan:

- **What will be built:**
  - Python backend workspace (`services/api/` + empty package scaffolds for the 5 engines) with FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic migrations, structured JSON logging, global error envelope, CORS, CSRF, rate limiting.
  - Full authentication & account management: register, login, logout, refresh token rotation, email verification token flow (dev console/log delivery adapter), forgot/reset password, active session listing/revocation, profile & preferences CRUD, soft account deletion, and Google/Microsoft OAuth provider stub ready for credentials.
  - Research project management CRUD (strict owner isolation) + real-time Dashboard Summary API returning actual DB counts and recent records.
  - React + TypeScript + Vite + Tailwind CSS frontend (`apps/web/`) with restrained academic-technology aesthetic: Landing page, Login/Register/Forgot/Reset, Onboarding, Workspace Sidebar Layout, Dashboard, Projects, Library/Discover/Chat/Graph/Reviews/Compare/Gaps/Hypotheses/Experiments/Reports clean scaffolded routes (clearly labeled as upcoming phase modules, no fake data!), and Profile/Settings.
  - `docker-compose.yml` for PostgreSQL 16 + Redis 7 + Azurite + Neo4j 5 + API + Web (plus seamless local no-Docker dev mode using SQLite WAL + in-memory cache/rate-limiter because Docker is not yet installed on this machine).
- **Files & modules affected:** `services/api/*`, `apps/web/*`, `docker-compose.yml`, `infrastructure/docker/*`, `tests/backend/*`, `tests/frontend/*`.
- **APIs & databases:** `/api/v1/health*`, `/api/v1/auth/*`, `/api/v1/users/me`, `/api/v1/dashboard/summary`, `/api/v1/projects*`. Core tables: `users`, `oauth_accounts`, `sessions`, `verification_tokens`, `user_preferences`, `audit_logs`, `research_projects`, `research_papers` (table schema ready), `project_papers` (table schema ready).
- **Testing:** `pytest` covering registration, duplicate email, Argon2 hashing, login/logout/refresh rotation, session revocation, unauthorized access denial, cross-user project isolation, CSRF/validation errors, dashboard real-count accuracy; `tsc --noEmit` + `vitest` + Vite production build on frontend.
- **Acceptance criteria:**
  1. New user can register, log in, refresh session, update profile/preferences, and log out.
  2. Authenticated user can create, edit, list, inspect, and delete research projects; another user gets 404/403.
  3. Dashboard displays live DB counts (0 on fresh account, real numbers after creating projects) with zero fake analytics.
  4. All backend & frontend automated tests and production build pass.

---

## 3. Acceptance Criteria Traceability (All 22 Master Criteria)

| # | Criterion | Phase |
|---|---|---|
| 1 | New user can register and log in | 1 |
| 2 | User can create a research project | 1 |
| 3 | User can retrieve actual research papers for a topic | 2 |
| 4 | User can manually upload research PDFs | 3 |
| 5 | System extracts and indexes paper contents | 3 |
| 6 | Users can manage their research libraries | 2–3 |
| 7 | Users can ask questions about their papers | 4 |
| 8 | Answers include verifiable source citations | 4, 6 |
| 9 | Users can compare multiple research papers | 4 |
| 10 | Users can explore relationships in a knowledge graph | 5 |
| 11 | Multi-hop research questions supported | 6 |
| 12 | Adaptive retrieval selects strategies | 6 |
| 13 | Research agents execute coordinated workflows | 7 |
| 14 | Literature reviews generated | 8 |
| 15 | Potential research gaps identified with evidence | 8 |
| 16 | Research hypotheses generated | 8 |
| 17 | Structured reports exported | 8 |
| 18 | User data remains private and isolated | 1–10 |
| 19 | Background tasks report processing status | 3, 7–8 |
| 20 | Automated tests cover critical workflows | 1–10 |
| 21 | Deployable to Azure via documented IaC | 10 |
| 22 | Monitoring and error reporting operational | 1, 10 |

---

## 4. Risk Register & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Local machine lacks Docker / Postgres / Redis | Blocks container-based local runs | Dual-mode dev adapter: full `docker-compose.yml` provided + working local SQLite/FTS5/disk fallback |
| Scholarly API rate limits (especially Semantic Scholar unauthenticated) | Partial search results | Respectful timeouts, retry w/ backoff, response caching (6h), partial-result graceful degradation, optional API key env var |
| Hallucinated citations or unsupported claims | Erodes core product trust | Strict `[chunk:<id>]` allowlist verifier + Critical Review Agent + explicit abstention mode |
| Prompt injection inside uploaded PDFs | Compromised agent behavior | Untrusted data delimiters, no shell/write tools in agents, strict Pydantic output parsing |
| Large graph rendering lag in browser | Poor UX | Server-side filtering, node caps (`<= 150`), progressive neighbor expansion |
| Cloud cost overruns | Unwanted billing | Zero paid resources provisioned without explicit user approval; dev tiers sized minimally |
| Python 3.13 wheel compatibility for ML packages | Install friction | Pin core API deps cleanly; keep heavy ML extras (`torch`, `transformers`, `sentence-transformers`) in optional dependency groups |
