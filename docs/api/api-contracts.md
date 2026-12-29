# GraphMind REST API Contracts & Frontend Route Map

Base URL: `/api/v1` (OpenAPI 3.1 auto-generated at `/docs` and `/openapi.json` in dev).

---

## 1. Cross-Cutting Conventions

### 1.1 Authentication & Security
- Browser clients use **HttpOnly, SameSite=Lax** cookies (`gm_access`, `gm_refresh`) + double-submit `X-CSRF-Token` header on mutating requests (`POST`, `PUT`, `PATCH`, `DELETE`).
- API clients may alternatively pass `Authorization: Bearer <access_token>`.
- Rate limiting via sliding window (Redis in prod, in-memory in single-process dev):
  - Auth endpoints: `10 req/min` per IP.
  - Discovery search: `20 req/min` per user.
  - AI/LLM endpoints: `30 req/min` per user (configurable).

### 1.2 Standard Error Envelope
Every non-2xx response returns:
```json
{
  "error": {
    "code": "RESOURCE_NOT_FOUND",
    "message": "Research project not found.",
    "details": {},
    "request_id": "req_01J..."
  }
}
```

### 1.3 Pagination
List endpoints accept `?page=1&page_size=20` (max `100`) and return:
```json
{
  "items": [],
  "total": 42,
  "page": 1,
  "page_size": 20
}
```

### 1.4 Live Progress Streaming (SSE)
- `GET /api/v1/jobs/{job_id}/events` (`text/event-stream`) — streams document ingestion stages (`uploaded` → `queued` → `extracting` → `analysing` → `generating_embeddings` → `indexing` → `graph_construction` → `completed` | `failed`) with `progress` (0–100) and `message`.
- `POST /api/v1/chat/message?stream=true` — optional SSE stream emitting `strategy`, `evidence`, `token`, `citations`, `done`, `error`.

---

## 2. REST API Route Groups

### 2.1 Authentication & Profile (`/api/v1/auth`, `/api/v1/users`)
| Method | Path | Description |
|---|---|---|
| `POST` | `/auth/register` | Register email + password (Argon2id), create session, send verification |
| `POST` | `/auth/login` | Authenticate, set HttpOnly cookies + return CSRF & user summary |
| `POST` | `/auth/logout` | Revoke current refresh session & clear cookies |
| `POST` | `/auth/refresh` | Rotate refresh token & issue new access token |
| `POST` | `/auth/verify-email` | Verify email via single-use hashed token |
| `POST` | `/auth/forgot-password` | Request password reset (constant-time non-enumerating response) |
| `POST` | `/auth/reset-password` | Reset password & revoke existing sessions |
| `GET` | `/auth/oauth/{provider}/start` | Redirect to Google / Microsoft OAuth 2.0 + PKCE |
| `GET` | `/auth/oauth/{provider}/callback` | Handle OAuth callback & link/create account |
| `GET` | `/auth/sessions` | List active sessions |
| `DELETE` | `/auth/sessions/{session_id}` | Revoke a specific session |
| `GET` | `/users/me` | Get profile + preferences |
| `PATCH` | `/users/me` | Update profile / preferences |
| `DELETE` | `/users/me` | Soft-delete account & schedule data purge |

### 2.2 Dashboard (`/api/v1/dashboard`)
| Method | Path | Description |
|---|---|---|
| `GET` | `/dashboard/summary` | Real database counts, recent projects, investigations, reviews, graph activity, reports |

### 2.3 Research Projects (`/api/v1/projects`)
| Method | Path | Description |
|---|---|---|
| `GET` | `/projects` | List user's projects |
| `POST` | `/projects` | Create project (`title`, `description`, `research_question`, `domain`) |
| `GET` | `/projects/{project_id}` | Project detail + paper count + activity summary |
| `PATCH` | `/projects/{project_id}` | Update project |
| `DELETE` | `/projects/{project_id}` | Delete project (owned only) |
| `GET` | `/projects/{project_id}/papers` | List papers in project |
| `POST` | `/projects/{project_id}/papers` | Attach existing library paper |
| `DELETE` | `/projects/{project_id}/papers/{paper_id}` | Detach paper from project |

### 2.4 Automatic Research Paper Discovery (`/api/v1/discovery`)
| Method | Path | Description |
|---|---|---|
| `POST` | `/discovery/search` | Search OpenAlex, Semantic Scholar, arXiv with filters, dedup, hybrid ranking |
| `GET` | `/discovery/paper/{paper_id}` | Detailed scholarly metadata + relevance explanation + provider links |
| `POST` | `/discovery/import` | Import one or more discovered papers into user library/project (+ optional OA PDF ingestion) |

### 2.5 Research Library & Uploads (`/api/v1/library`)
| Method | Path | Description |
|---|---|---|
| `GET` | `/library` | Filterable/searchable library (topic, author, year, tag, status, bookmark) |
| `POST` | `/library/upload` | Multipart PDF upload (single/multiple), validate, store, enqueue pipeline |
| `GET` | `/library/{paper_id}` | Paper detail, metadata, files, processing status, notes, tags, related papers |
| `PATCH` | `/library/{paper_id}` | Update bookmark, reading status, tags, collection |
| `DELETE` | `/library/{paper_id}` | Remove paper from user library (purge private file if unreferenced) |
| `GET` | `/library/{paper_id}/file` | Authenticated download / short-lived SAS redirect for original PDF |
| `POST` | `/library/{paper_id}/retry` | Retry failed processing job |
| `GET` | `/library/{paper_id}/analysis` | Retrieve structured 10-field paper analysis with source refs |
| `POST` | `/library/{paper_id}/analysis/regenerate` | Re-run Paper Analysis Agent |
| `GET/POST` | `/library/{paper_id}/notes` | List or create research notes |
| `PATCH/DELETE` | `/library/notes/{note_id}` | Update or delete note |
| `GET/POST` | `/tags` | Manage user tags |

### 2.6 Conversational Research Chat (`/api/v1/chat`)
| Method | Path | Description |
|---|---|---|
| `GET` | `/chat/sessions` | List user's chat sessions |
| `POST` | `/chat/sessions` | Create chat session with scope (`paper`, `selected_papers`, `project`, `library`) |
| `GET` | `/chat/sessions/{session_id}` | Load session messages + citations + strategy metadata |
| `DELETE` | `/chat/sessions/{session_id}` | Delete session |
| `POST` | `/chat/message` | Submit question; runs Adaptive GraphRAG & returns verified citations (supports SSE) |

### 2.7 Knowledge Graph (`/api/v1/graph`)
| Method | Path | Description |
|---|---|---|
| `GET` | `/graph` | Fetch filtered initial subgraph (project, year range, node/relation types, max nodes) |
| `GET` | `/graph/search` | Search graph concepts/papers/authors/methods/datasets |
| `GET` | `/graph/neighbours` | Progressively expand connected nodes around a node ID (capped) |
| `GET` | `/graph/edges/{edge_id}` | Inspect relationship provenance snippet & source paper |

### 2.8 Literature Reviews & Comparisons (`/api/v1/reviews`, `/api/v1/comparisons`)
| Method | Path | Description |
|---|---|---|
| `GET` | `/reviews` | List literature reviews |
| `POST` | `/reviews` | Generate structured literature review job |
| `GET` | `/reviews/{review_id}` | Review detail with section-level citations |
| `PATCH` | `/reviews/{review_id}` | Edit review section text |
| `POST` | `/reviews/{review_id}/sections/{section_key}/regenerate` | Regenerate a specific section |
| `GET` | `/comparisons` | List saved comparison matrices |
| `POST` | `/comparisons` | Compare 2+ papers with citation-backed matrix & comparability warnings |
| `GET` | `/comparisons/{comparison_id}` | Retrieve comparison matrix |

### 2.9 Research Discovery: Gaps, Hypotheses & Experiments
| Method | Path | Description |
|---|---|---|
| `GET` | `/research-gaps` | List gaps (filter by project/status/type) |
| `POST` | `/research-gaps/analyze` | Trigger gap-identification workflow on project collection |
| `PATCH` | `/research-gaps/{gap_id}` | Update status / notes |
| `GET` | `/hypotheses` | List hypotheses |
| `POST` | `/hypotheses/generate` | Generate hypotheses from gap or project |
| `PATCH` | `/hypotheses/{hypothesis_id}` | Edit/save/archive hypothesis |
| `GET` | `/experiments` | List experiment plans |
| `POST` | `/experiments` | Convert hypothesis into reproducible experiment plan + code template |
| `GET` | `/experiments/{experiment_id}` | Experiment plan & logged results |
| `POST` | `/experiments/{experiment_id}/results` | Log manual experiment configuration & metrics |

### 2.10 Reports & Exports (`/api/v1/reports`)
| Method | Path | Description |
|---|---|---|
| `GET` | `/reports` | List generated reports |
| `POST` | `/reports` | Generate report from paper/review/comparison/graph/gaps/hypotheses/experiment |
| `GET` | `/reports/{report_id}/export` | Download/export in `pdf`, `markdown`, `csv`, or `json` |

### 2.11 System & Health
| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Liveness probe |
| `GET` | `/health/ready` | Readiness probe (DB + active adapters status) |

---

## 3. Frontend Route Map (17 Screens)

| Route | Screen | Primary APIs |
|---|---|---|
| `/` | Landing Page | Public static + CTA |
| `/login`, `/register`, `/forgot-password`, `/reset-password` | Auth Flows | `/auth/*` |
| `/onboarding` | User Onboarding | `/users/me`, `/projects` |
| `/dashboard` | Workspace Dashboard | `/dashboard/summary`, `/projects` |
| `/discover` | Discover Papers | `/discovery/search`, `/discovery/import` |
| `/papers/:paperId` | Paper Detail & Analysis | `/library/:id`, `/analysis`, `/notes`, `/file` |
| `/library` | My Research Library | `/library`, `/library/upload`, `/tags` |
| `/projects/:projectId` | Research Project Workspace | `/projects/:id/*` |
| `/chat` | Research Chat | `/chat/*` |
| `/graph` | Knowledge Graph Explorer | `/graph/*` |
| `/reviews` | Literature Review Workspace | `/reviews/*` |
| `/compare` | Paper Comparison | `/comparisons/*` |
| `/gaps` | Research Gap Explorer | `/research-gaps/*` |
| `/hypotheses` | Hypothesis Workspace | `/hypotheses/*` |
| `/experiments` | Experiment Planner | `/experiments/*` |
| `/reports` | Reports & Exports | `/reports/*` |
| `/settings` | Profile & Settings | `/users/me`, `/auth/sessions` |
