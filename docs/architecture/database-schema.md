# GraphMind Data Architecture & Schemas

GraphMind uses four specialized data stores kept logically consistent through idempotent background jobs and stable UUID/DOI identifiers:

1. **PostgreSQL** (primary system of record — auth, projects, metadata, provenance, AI artifacts, logs).
2. **Neo4j** (knowledge graph — entities, relationships, provenance edges, multi-hop traversals).
3. **Azure AI Search** (hybrid BM25 + dense vector index for document chunks).
4. **Azure Blob Storage** (binary PDFs, extracted page artifacts, exported reports).
5. **Redis** (job broker, rate limits, discovery API cache, SSE pub/sub).

---

## 1. PostgreSQL Schema (Primary Application Store)

All tables use `UUID` primary keys (v4 or v7), `created_at` / `updated_at` (`TIMESTAMPTZ`), and UTC timestamps. Migrations are managed with **Alembic**.

### 1.1 Identity & Access

- **`users`**: `id`, `email` (unique, citext/lowercase), `password_hash` (nullable for OAuth-only), `full_name`, `avatar_url`, `role` (`user`|`admin`), `is_email_verified`, `email_verified_at`, `is_active`, `deleted_at` (soft-delete + purge workflow), `created_at`, `updated_at`.
- **`oauth_accounts`**: `id`, `user_id` FK→`users`, `provider` (`google`|`microsoft`), `provider_user_id`, `email`, `created_at`. Unique `(provider, provider_user_id)`.
- **`sessions`**: `id`, `user_id` FK→`users`, `refresh_token_hash` (unique), `device_info`, `ip_address`, `user_agent`, `expires_at`, `revoked_at`, `created_at`.
- **`verification_tokens`**: `id`, `user_id` FK→`users`, `token_hash` (unique), `purpose` (`email_verify`|`password_reset`), `expires_at`, `used_at`, `created_at`.
- **`user_preferences`**: `user_id` PK/FK→`users`, `default_llm_provider`, `default_retrieval_mode` (`adaptive`|`vector`|`hybrid`|`graph`), `citation_style` (`apa`|`ieee`|`mla`|`bibtex`), `onboarding_completed`, `theme`, `updated_at`.
- **`audit_logs`**: `id`, `user_id` nullable FK→`users`, `action`, `resource_type`, `resource_id`, `metadata_json`, `ip_address`, `created_at`.

### 1.2 Projects & Globally Shared Scholarly Metadata

- **`research_projects`**: `id`, `owner_id` FK→`users`, `title`, `description`, `research_question`, `domain`, `status` (`active`|`archived`), `created_at`, `updated_at`. Index `(owner_id, updated_at DESC)`.
- **`research_papers`** *(canonical scholarly metadata — never stores private PDF bytes)*:
  - `id` UUID PK
  - `canonical_doi` VARCHAR (unique, nullable, normalized lowercase)
  - `openalex_id`, `semantic_scholar_id`, `arxiv_id` (unique nullable indexed)
  - `title`, `normalized_title` (indexed for fuzzy dedup)
  - `abstract`, `publication_year`, `publication_date`, `venue`
  - `citation_count` (nullable; explicitly sourced from scholarly APIs)
  - `citation_source`, `citation_updated_at`
  - `is_open_access`, `open_access_pdf_url`, `external_url`
  - `topics_json`, `fields_of_study_json`
  - `is_private_upload` BOOLEAN (true when created from a user PDF without matching public metadata)
  - `owner_id` nullable FK→`users` (required non-null when `is_private_upload = true`)
  - `created_at`, `updated_at`
- **`paper_authors`**: `id`, `paper_id` FK→`research_papers`, `author_name`, `author_order`, `orcid`, `provider_author_id`, `affiliation`.
- **`paper_metadata`**: `id`, `paper_id` FK→`research_papers` (unique), `language`, `page_count`, `publisher`, `volume`, `issue`, `pages`, `raw_sources_json`, `structured_analysis_json`, `analysis_version`, `analysis_updated_at`.

> **Isolation invariant:** Any query on `research_papers` MUST filter `(is_private_upload = false OR owner_id = :current_user_id)`.

### 1.3 User Library, Files & Chunks

- **`paper_collections`**: `id`, `owner_id` FK→`users`, `project_id` nullable FK→`research_projects`, `name`, `description`, `created_at`.
- **`project_papers`** *(join linking user library/project to a paper)*:
  - `id`, `owner_id` FK→`users`, `project_id` nullable FK→`research_projects`, `collection_id` nullable FK→`paper_collections`, `paper_id` FK→`research_papers`
  - `import_source` (`openalex`|`semantic_scholar`|`arxiv`|`manual_upload`|`doi`)
  - `is_bookmarked` BOOLEAN, `reading_status` (`unread`|`reading`|`reviewed`)
  - `relevance_score` nullable FLOAT, `relevance_explanation_json`
  - `created_at`, `updated_at`. Unique `(owner_id, project_id, paper_id)`.
- **`paper_files`**:
  - `id`, `owner_id` FK→`users`, `paper_id` FK→`research_papers`
  - `storage_backend` (`azure_blob`|`local`), `blob_path`, `original_filename`, `mime_type`, `file_size_bytes`, `sha256_hash`
  - `processing_status` (`uploaded`|`queued`|`extracting`|`analysing`|`generating_embeddings`|`indexing`|`graph_construction`|`completed`|`failed`)
  - `processing_progress` INT (0–100), `processing_error_code`, `processing_error_message`, `ocr_used` BOOLEAN, `page_count` INT, `retry_count` INT
  - `indexed_at`, `created_at`, `updated_at`.
- **`processing_jobs`**: `id`, `owner_id` FK→`users`, `job_type`, `target_type`, `target_id`, `status`, `progress`, `current_stage`, `attempt`, `error_message`, `celery_task_id`, `started_at`, `completed_at`, `created_at`.
- **`document_chunks`**:
  - `id`, `owner_id` FK→`users`, `paper_id` FK→`research_papers`, `file_id` FK→`paper_files`
  - `chunk_index` INT, `section_heading`, `page_start` INT, `page_end` INT, `char_start` INT, `char_end` INT
  - `content` TEXT, `content_hash` VARCHAR, `token_count` INT
  - `embedding_model`, `search_index_id` (maps to Azure AI Search key), `created_at`.
- **`research_notes`**: `id`, `owner_id` FK→`users`, `paper_id` FK→`research_papers`, `project_id` nullable FK→`research_projects`, `title`, `content_md`, `page_ref` nullable INT, `created_at`, `updated_at`.
- **`research_tags`**: `id`, `owner_id` FK→`users`, `name`, `color`. Unique `(owner_id, name)`.
- **`paper_tags`**: `project_paper_id` FK→`project_papers`, `tag_id` FK→`research_tags`, PK composite.

### 1.4 Conversations, Investigations & Agent Telemetry

- **`chat_sessions`**: `id`, `owner_id` FK→`users`, `project_id` nullable FK→`research_projects`, `title`, `scope_type` (`paper`|`selected_papers`|`project`|`library`), `scope_paper_ids_json`, `retrieval_mode_override` nullable, `created_at`, `updated_at`.
- **`chat_messages`**: `id`, `session_id` FK→`chat_sessions`, `owner_id` FK→`users`, `role` (`user`|`assistant`|`system`), `content_md`, `citations_json`, `retrieval_strategy`, `evidence_status` (`sufficient`|`partial`|`insufficient`), `latency_ms`, `token_usage_json`, `estimated_cost_usd`, `investigation_id` nullable FK→`investigations`, `created_at`.
- **`investigations`**: `id`, `owner_id` FK→`users`, `project_id` nullable FK→`research_projects`, `workflow_type` (`adaptive_qa`|`paper_analysis`|`literature_review`|`gap_analysis`|`hypothesis_gen`), `query_text`, `status`, `selected_strategy`, `strategy_rationale`, `result_json`, `total_tokens`, `total_latency_ms`, `estimated_cost_usd`, `created_at`, `completed_at`.
- **`agent_execution_logs`**: `id`, `investigation_id` FK→`investigations`, `owner_id` FK→`users`, `agent_name`, `step_order` INT, `input_summary_json`, `output_json`, `tool_calls_json`, `status`, `error_message`, `prompt_tokens`, `completion_tokens`, `latency_ms`, `created_at`.

### 1.5 Research Synthesis, Discovery & Reports

- **`literature_reviews`**: `id`, `owner_id` FK→`users`, `project_id` FK→`research_projects`, `title`, `topic`, `date_from`, `date_to`, `depth` (`concise`|`standard`|`deep`), `paper_ids_json`, `sections_json` *(editable per section with citations)*, `references_json`, `status`, `created_at`, `updated_at`.
- **`paper_comparisons`**: `id`, `owner_id` FK→`users`, `project_id` nullable FK→`research_projects`, `title`, `paper_ids_json`, `matrix_json` *(dimension rows × paper cols, each cell with citations + comparability warning flags)*, `created_at`, `updated_at`.
- **`research_gaps`**: `id`, `owner_id` FK→`users`, `project_id` FK→`research_projects`, `title`, `gap_type` (`under_explored_combo`|`repeated_limitation`|`conflicting_finding`|`underused_dataset`|`coverage_gap`), `statement`, `supporting_paper_ids_json`, `supporting_evidence_json`, `contradicting_evidence_json`, `rationale`, `confidence` (`low`|`medium`|`high`), `limitations_note`, `suggested_searches_json`, `status` (`open`|`investigating`|`dismissed`|`converted`), `created_at`.
- **`hypotheses`**: `id`, `owner_id` FK→`users`, `project_id` FK→`research_projects`, `gap_id` nullable FK→`research_gaps`, `statement`, `motivation`, `supporting_papers_json`, `contradicting_evidence_json`, `methodologies_json`, `suggested_datasets_json`, `evaluation_metrics_json`, `feasibility_note`, `limitations_note`, `novelty_warning` *(default: not novelty-verified)*, `status` (`draft`|`saved`|`archived`), `created_at`, `updated_at`.
- **`experiment_plans`**: `id`, `owner_id` FK→`users`, `project_id` FK→`research_projects`, `hypothesis_id` nullable FK→`hypotheses`, `title`, `objective`, `independent_vars_json`, `dependent_vars_json`, `baselines_json`, `datasets_json`, `metrics_json`, `procedure_md`, `expected_challenges_json`, `reproducibility_json`, `code_template_md`, `created_at`, `updated_at`.
- **`experiment_results`**: `id`, `experiment_plan_id` FK→`experiment_plans`, `owner_id` FK→`users`, `config_json`, `metrics_result_json`, `notes_md`, `execution_mode` (`manual_entry`|`sandbox_future`), `created_at`.
- **`generated_reports`**: `id`, `owner_id` FK→`users`, `project_id` nullable FK→`research_projects`, `report_type` (`paper_summary`|`comparison`|`literature_review`|`knowledge_graph`|`research_gaps`|`hypotheses`|`experiment_plan`), `source_id`, `title`, `format` (`pdf`|`markdown`|`csv`|`json`), `blob_path`, `file_size_bytes`, `status`, `created_at`.

### 1.6 Entity Relationship Overview

```mermaid
erDiagram
    users ||--o{ sessions : has
    users ||--o{ research_projects : owns
    users ||--o{ paper_files : uploads
    users ||--o{ chat_sessions : starts
    research_projects ||--o{ project_papers : includes
    research_papers ||--o{ project_papers : referenced_by
    research_papers ||--o{ paper_authors : authored_by
    research_papers ||--o| paper_metadata : describes
    research_papers ||--o{ paper_files : stored_as
    paper_files ||--o{ document_chunks : split_into
    chat_sessions ||--o{ chat_messages : contains
    investigations ||--o{ agent_execution_logs : records
    research_projects ||--o{ literature_reviews : generates
    research_projects ||--o{ research_gaps : identifies
    research_gaps ||--o{ hypotheses : inspires
    hypotheses ||--o{ experiment_plans : plans
    experiment_plans ||--o{ experiment_results : logs
```

---

## 2. Neo4j Knowledge Graph Schema

### 2.1 Node Labels & Constraints

| Label | Unique Key | Key Properties |
|---|---|---|
| `Paper` | `paper_id` | `title`, `year`, `doi`, `venue`, `owner_scope` (`public` or `user:{id}`), `project_ids[]` |
| `Author` | `canonical_key` | `name`, `orcid`, `affiliation` |
| `Topic` | `canonical_name` | `name`, `domain` |
| `Algorithm` | `canonical_name` | `name`, `aliases[]` |
| `Model` | `canonical_name` | `name`, `family`, `aliases[]` |
| `Dataset` | `canonical_name` | `name`, `domain`, `aliases[]` |
| `Metric` | `canonical_name` | `name`, `unit` |
| `Finding` | `finding_id` | `summary`, `paper_id`, `owner_id`, `page_ref`, `chunk_id` |
| `Limitation` | `limitation_id` | `summary`, `paper_id`, `owner_id`, `page_ref`, `chunk_id` |

### 2.2 Relationship Types

- `(Paper)-[:AUTHORED_BY {order}]->(Author)`
- `(Paper)-[:USES_METHOD]->(Algorithm|Model)`
- `(Paper)-[:EVALUATED_ON]->(Dataset)`
- `(Paper)-[:INVESTIGATES]->(Topic)`
- `(Paper)-[:INTRODUCES]->(Algorithm|Model|Dataset)`
- `(Paper)-[:EXTENDS]->(Paper|Model|Algorithm)`
- `(Paper)-[:CITES]->(Paper)`
- `(Paper)-[:COMPARES_WITH]->(Paper|Model|Algorithm)`
- `(Paper)-[:REPORTS_FINDING]->(Finding)`
- `(Paper)-[:IDENTIFIES_LIMITATION]->(Limitation)`

**Provenance properties on every extracted edge:**
- `source_paper_id` (UUID)
- `owner_id` (UUID or `"public"` for scholarly metadata edges)
- `chunk_id` (UUID nullable)
- `page_ref` (INT nullable)
- `evidence_snippet` (short quoted excerpt, max 400 chars)
- `confidence` (FLOAT 0–1)
- `extraction_method` (`metadata`|`llm_structured`|`rule`)

**Security rule:** Every Cypher query executed for a user filters `owner_id IN ['public', $current_user_id]` and enforces max traversal depth (`1..3`) and node limit (`<= 150` per UI expansion).

---

## 3. Azure AI Search Index Schema (`graphmind-chunks`)

| Field | Type | Attributes | Purpose |
|---|---|---|---|
| `id` | `Edm.String` | key | `document_chunks.id` |
| `owner_id` | `Edm.String` | filterable | Hard tenant isolation filter |
| `project_ids` | `Collection(Edm.String)` | filterable | Scope to project |
| `paper_id` | `Edm.String` | filterable | Scope to paper(s) |
| `paper_title` | `Edm.String` | searchable | Lexical boost |
| `section_heading` | `Edm.String` | searchable, filterable | Section context |
| `page_start` / `page_end` | `Edm.Int32` | filterable | Citation page span |
| `publication_year` | `Edm.Int32` | filterable, sortable | Date filters |
| `content` | `Edm.String` | searchable (BM25) | Chunk passage text |
| `content_vector` | `Collection(Edm.Single)` | searchable (HNSW, cosine) | Dense embedding (dimension matches configured model, e.g., 384/768/1536) |

---

## 4. Storage & Redis Layout

### 4.1 Blob Storage Containers (Private)

- `papers-raw/{owner_id}/{paper_id}/{file_id}.pdf`
- `papers-extracted/{owner_id}/{paper_id}/{file_id}/structured.json`
- `reports-generated/{owner_id}/{report_id}.{ext}`

Access is granted only via short-lived (5–15 min) SAS URLs or authenticated streaming proxy endpoints.

### 4.2 Redis Namespaces

- `gm:discovery:{sha256(query+filters)}` — Cached scholarly search results (TTL 6h).
- `gm:ratelimit:{scope}:{id}` — Sliding-window rate limit counters.
- `gm:job:events:{job_id}` — Pub/sub channel backing SSE progress streams.
- `celery` — Task broker queues: `documents`, `embeddings`, `graph`, `agents`, `reports`.
