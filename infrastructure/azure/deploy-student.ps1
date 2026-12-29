<#
.SYNOPSIS
  Deploys GraphMind to Azure for Students (~$0.15/mo on $100 free credit).
  Cross-platform: works identically in Windows PowerShell and Linux Azure Cloud Shell.
  - Registers required Azure resource providers automatically.
  - Single Azure Container App (Consumption, scale-to-zero) serving React SPA + FastAPI API.
  - Persistent Azure Files share mounted at /app/data for BOTH SQLite DB & uploaded PDFs.
#>
param(
    [string]$ResourceGroup = "rg-graphmind-student",
    [string]$Location = "centralindia",
    [string]$AppName = "graphmind-app",
    [string]$EnvName = "cae-graphmind-student",
    [string]$Image = "ghcr.io/sidisgr8/graphmind:latest",
    [switch]$SkipStorage
)

$ErrorActionPreference = "Stop"

function Invoke-Az {
    param([Parameter(Mandatory)][string[]]$ArgsList)
    & az @ArgsList
    if ($LASTEXITCODE -ne 0) {
        throw "Azure CLI command failed (exit $LASTEXITCODE): az $($ArgsList -join ' ')"
    }
}

Write-Host "Checking Azure CLI login..." -ForegroundColor Cyan
$account = (az account show --output json) | ConvertFrom-Json
if (-not $account) { throw "Not logged into Azure. Run 'az login' first." }
Write-Host "Using subscription: $($account.name) ($($account.id))" -ForegroundColor Green

Write-Host "`nRegistering required Azure resource providers (first-time setup)..." -ForegroundColor Cyan
foreach ($ns in @("Microsoft.App", "Microsoft.Storage", "Microsoft.OperationalInsights")) {
    $state = az provider show --namespace $ns --query registrationState -o tsv 2>$null
    if ($state -ne "Registered") {
        Write-Host "  Registering $ns (was: $state)..." -ForegroundColor Yellow
        Invoke-Az @("provider", "register", "--namespace", $ns, "--wait")
    } else {
        Write-Host "  $ns already Registered." -ForegroundColor DarkGray
    }
}

Write-Host "`nCreating resource group $ResourceGroup in $Location..." -ForegroundColor Cyan
Invoke-Az @("group", "create", "--name", $ResourceGroup, "--location", $Location, "--output", "none")

Write-Host "Creating Azure Container Apps environment ($EnvName)..." -ForegroundColor Cyan
$existingEnv = az containerapp env show --name $EnvName --resource-group $ResourceGroup --query name -o tsv 2>$null
if (-not $existingEnv) {
    Invoke-Az @(
        "containerapp", "env", "create",
        "--name", $EnvName,
        "--resource-group", $ResourceGroup,
        "--location", $Location,
        "--logs-destination", "none",
        "--output", "none"
    )
} else {
    Write-Host "  Environment $EnvName already exists." -ForegroundColor DarkGray
}

$StorageReady = $false
$StorageName = ""
if (-not $SkipStorage) {
    $StorageName = "stgm" + ($account.id -replace "-", "").Substring(0, 8) + "01"
    Write-Host "`nEnsuring persistent Storage Account ($StorageName) & Azure Files share..." -ForegroundColor Cyan
    $existingSt = az storage account show --name $StorageName --resource-group $ResourceGroup --query name -o tsv 2>$null
    if (-not $existingSt) {
        Invoke-Az @(
            "storage", "account", "create",
            "--name", $StorageName,
            "--resource-group", $ResourceGroup,
            "--location", $Location,
            "--sku", "Standard_LRS",
            "--kind", "StorageV2",
            "--min-tls-version", "TLS1_2",
            "--allow-blob-public-access", "false",
            "--output", "none"
        )
    }

    $StorageKey = (az storage account keys list `
        --resource-group $ResourceGroup `
        --account-name $StorageName `
        --query "[0].value" -o tsv)
    if (-not $StorageKey) { throw "Could not retrieve storage account key for $StorageName." }

    Invoke-Az @(
        "storage", "share-rm", "create",
        "--resource-group", $ResourceGroup,
        "--storage-account", $StorageName,
        "--name", "graphmind-data",
        "--quota", "5",
        "--output", "none"
    )

    Write-Host "Linking Azure Files share to Container Apps environment..." -ForegroundColor Cyan
    Invoke-Az @(
        "containerapp", "env", "storage", "set",
        "--name", $EnvName,
        "--resource-group", $ResourceGroup,
        "--storage-name", "gmdata",
        "--azure-file-account-name", $StorageName,
        "--azure-file-account-key", $StorageKey,
        "--azure-file-share-name", "graphmind-data",
        "--access-mode", "ReadWrite",
        "--output", "none"
    )
    $StorageReady = $true
}

$JwtSecret = [Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
$CsrfSecret = [Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
$JournalMode = if ($StorageReady) { "DELETE" } else { "WAL" }

Write-Host "`nDeploying Container App ($AppName) from $Image ..." -ForegroundColor Cyan
$existingApp = az containerapp show --name $AppName --resource-group $ResourceGroup --query name -o tsv 2>$null
if (-not $existingApp) {
    Invoke-Az @(
        "containerapp", "create",
        "--name", $AppName,
        "--resource-group", $ResourceGroup,
        "--environment", $EnvName,
        "--image", $Image,
        "--target-port", "8000",
        "--ingress", "external",
        "--min-replicas", "0",
        "--max-replicas", "1",
        "--cpu", "0.5",
        "--memory", "1.0Gi",
        "--env-vars",
            "APP_ENV=production",
            "LOG_FORMAT=json",
            "COOKIE_SECURE=true",
            "COOKIE_SAMESITE=lax",
            "JWT_SECRET_KEY=$JwtSecret",
            "CSRF_SECRET_KEY=$CsrfSecret",
            "DATABASE_URL=sqlite:////app/data/graphmind.db",
            "SQLITE_JOURNAL_MODE=$JournalMode",
            "LOCAL_STORAGE_PATH=/app/data/storage",
        "--output", "none"
    )
} else {
    Write-Host "  Container App already exists; updating image..." -ForegroundColor DarkGray
    Invoke-Az @(
        "containerapp", "update",
        "--name", $AppName,
        "--resource-group", $ResourceGroup,
        "--image", $Image,
        "--output", "none"
    )
}

if ($StorageReady) {
    Write-Host "Attaching persistent Azure Files mount at /app/data..." -ForegroundColor Cyan
    $TempDir = if ($env:TEMP) { $env:TEMP } else { [System.IO.Path]::GetTempPath() }
    $YamlPath = Join-Path $TempDir "graphmind-ca.yaml"
    az containerapp show --name $AppName --resource-group $ResourceGroup --output yaml | Out-File -FilePath $YamlPath -Encoding utf8

    # Safe YAML edit using python (pre-installed in Azure Cloud Shell)
    python3 -c @"
import yaml, sys
p = r'$YamlPath'
with open(p, 'r', encoding='utf-8') as f:
    doc = yaml.safe_load(f)
tmpl = doc['properties']['template']
tmpl['volumes'] = [{'name': 'gmdata-vol', 'storageType': 'AzureFile', 'storageName': 'gmdata'}]
for c in tmpl['containers']:
    c['volumeMounts'] = [{'volumeName': 'gmdata-vol', 'mountPath': '/app/data'}]
with open(p, 'w', encoding='utf-8') as f:
    yaml.safe_dump(doc, f, sort_keys=False)
"@
    if ($LASTEXITCODE -eq 0) {
        Invoke-Az @("containerapp", "update", "--name", $AppName, "--resource-group", $ResourceGroup, "--yaml", $YamlPath, "--output", "none")
    } else {
        Write-Warning "Could not auto-patch YAML mount; app deployed without persistent volume."
    }
    Remove-Item -Force -ErrorAction SilentlyContinue $YamlPath
}

$Fqdn = az containerapp show --name $AppName --resource-group $ResourceGroup --query properties.configuration.ingress.fqdn -o tsv
Write-Host "Configuring FRONTEND_URL / CORS_ORIGINS = https://$Fqdn ..." -ForegroundColor Cyan
Invoke-Az @(
    "containerapp", "update",
    "--name", $AppName,
    "--resource-group", $ResourceGroup,
    "--set-env-vars", "FRONTEND_URL=https://$Fqdn", "CORS_ORIGINS=https://$Fqdn",
    "--output", "none"
)

Write-Host "`n============================================================" -ForegroundColor Green
Write-Host "GraphMind is LIVE at: https://$Fqdn" -ForegroundColor Green
Write-Host "Health check:         https://$Fqdn/api/v1/health/ready" -ForegroundColor Green
if ($StorageReady) {
    Write-Host "Persistent storage:   $StorageName/graphmind-data -> /app/data" -ForegroundColor Green
}
Write-Host "============================================================" -ForegroundColor Green
