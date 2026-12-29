# GraphMind Azure Deployment & DevOps Plan

> **Cost guardrail:** Do NOT provision paid Azure resources or run `terraform apply` against production without explicit user approval.

## 1. Target Azure Architecture

```mermaid
flowchart TB
    DNS["Azure DNS + HTTPS"] --> FD["Azure Front Door (CDN + WAF)"]
    FD --> Static["Azure Blob Storage ($web — React SPA)"]
    FD --> API["Azure Container Apps: api (FastAPI)"]

    API --> PG["Azure Database for PostgreSQL (Flexible Server)"]
    API --> Redis["Azure Managed Redis"]
    API --> Search["Azure AI Search (Hybrid BM25 + Vector)"]
    API --> Blob["Azure Blob Storage (Private PDFs & Reports)"]
    API --> Neo4j["Neo4j AuraDB (Azure-compatible region)"]
    API --> OAI["Azure OpenAI (LLM + Embeddings)"]
    API --> KV["Azure Key Vault (Managed Identity RBAC)"]

    Redis --> Worker["Azure Container Apps: worker (Celery)"]
    Worker --> PG
    Worker --> Search
    Worker --> Blob
    Worker --> Neo4j
    Worker --> OAI
    Worker --> KV

    ACR["Azure Container Registry"] --> API
    ACR --> Worker

    API --> Mon["Azure Monitor + Application Insights"]
    Worker --> Mon
```

## 2. Infrastructure Modules (`infrastructure/terraform/`)

Planned Terraform structure with separate `dev` and `prod` variable files (`environments/dev.tfvars`, `environments/prod.tfvars`):

- `modules/network` — VNet, subnets, private endpoints where enabled.
- `modules/registry` — Azure Container Registry (Basic for dev, Standard for prod).
- `modules/storage` — Storage Account with `$web` static hosting + private containers (`papers-raw`, `papers-extracted`, `reports-generated`), TLS 1.2+, blob soft-delete.
- `modules/database` — PostgreSQL Flexible Server (Burstable B1ms for dev, General Purpose + HA for prod).
- `modules/search` — Azure AI Search service (Free/Basic for dev, Standard for prod).
- `modules/keyvault` — Key Vault with RBAC authorization & managed identity assignments.
- `modules/container_apps` — Container Apps Environment, `api` app (HTTP ingress, autoscaling), `worker` app (KEDA Redis queue scaler), batch Jobs.
- `modules/monitoring` — Log Analytics workspace, Application Insights, alert rules (5xx spike, worker failure rate, queue backlog).
- `modules/frontdoor` — Azure Front Door + DNS + WAF profile.

## 3. CI/CD Pipeline (GitHub Actions)

Planned workflows in `.github/workflows/`:

1. **`ci.yml`** (on PR & push to `main`):
   - Backend: `ruff` lint, `mypy` (optional/strict on core), `pytest` (unit + API + auth tests).
   - Frontend: `npm ci`, `tsc --noEmit`, `eslint`, `vitest run`, `npm run build`.
   - Security: dependency audit & secret scanning.
2. **`deploy.yml`** (manual dispatch / tag, approval-gated for `prod`):
   - Build Docker images (`api`, `worker`, `web`).
   - Push to Azure Container Registry via OIDC federated credentials (no long-lived secrets).
   - Run Alembic migrations as a Container Apps Job.
   - Update Container Apps revisions & upload `apps/web/dist` to `$web`.
   - Execute smoke tests (`/api/v1/health`, `/api/v1/health/ready`, auth + static check).

## 4. Security & Operations Checklist

- Managed Identity for ACR pull, Key Vault secrets, Blob Storage, Azure AI Search, and Azure OpenAI.
- Zero hardcoded credentials; `.env` gitignored; `.env.example` committed with placeholders only.
- Private containers with time-limited SAS URLs (5–15 min) or authenticated proxy streaming.
- Structured JSON logs with `request_id`, `user_id` (hashed/opaque), `investigation_id`, latency, token count, cost estimate.
- Automated PostgreSQL point-in-time backups + documented restore drill.
- Explicit user data deletion flow removes DB rows, search index chunks, Neo4j user-scoped nodes/edges, and private blobs.

## 5. Deployment Verification Rule

No environment is marked deployed until:
1. Terraform apply succeeds cleanly.
2. Migrations succeed.
3. Containers pass liveness & readiness checks.
4. End-to-end smoke test registers a user, creates a project, searches real scholarly APIs, uploads a PDF, and receives a cited answer.
