# GraphMind Azure Deployment Runbook

> **Important:** No paid Azure resources are provisioned automatically. Obtain explicit budget
> and environment approval before running `terraform apply`.

## Prerequisites

- Azure CLI (`az`) logged in with sufficient RBAC permissions.
- Terraform `>= 1.7.0`.
- Neo4j AuraDB instance (optional, Azure-compatible region) if switching from SQL graph storage.
- Azure OpenAI deployment or compatible LLM endpoint credentials.

## 1. Provision Infrastructure (Terraform)

```powershell
cd infrastructure/terraform
cp environments/dev.tfvars.example environments/dev.tfvars
$env:TF_VAR_postgres_admin_password = "<strong-random-password>"
terraform init
terraform plan -var-file=environments/dev.tfvars
# Review the plan carefully before applying:
terraform apply -var-file=environments/dev.tfvars
```

## 2. Populate Secrets in Azure Key Vault

Store the following secrets in `kv-graphmind-<env>` (never commit to Git):

- `JWT_SECRET_KEY` (64-char random secret)
- `CSRF_SECRET_KEY` (64-char random secret)
- `DATABASE_URL` (`postgresql+psycopg://...`)
- `AZURE_OPENAI_API_KEY` / `LLM_API_KEY`
- `SEMANTIC_SCHOLAR_API_KEY` (optional)
- `NEO4J_PASSWORD` (optional)

## 3. Configure GitHub Actions OIDC

Configure repository secrets `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`
and environment variables `ACR_NAME`, `STORAGE_ACCOUNT_NAME`, `API_BASE_URL`.

Trigger `.github/workflows/deploy-azure.yml` via **Actions → Run workflow**.

## 4. Database Migrations & Smoke Tests

1. Run `alembic upgrade head` against Azure Database for PostgreSQL.
2. Verify `GET /api/v1/health` returns `{"status": "ok"}`.
3. Verify `GET /api/v1/health/ready` returns `{"status": "ready", "database": "ok"}`.
4. Confirm registration, project creation, OpenAlex/arXiv discovery, PDF upload, Adaptive GraphRAG
   chat with verified citations, and report PDF export end-to-end.
