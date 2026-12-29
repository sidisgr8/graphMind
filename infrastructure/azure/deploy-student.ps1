<#
.SYNOPSIS
  Deploys GraphMind to Azure for Students (~$0.15/mo on $100 free credit).
  - Container App Consumption (scale-to-zero, free monthly grant).
  - Free ghcr.io image from GitHub Actions (saves ~$5/mo vs ACR Basic).
  - Persistent Azure Files share mounted at /app/data so BOTH SQLite DB & uploaded PDFs
    survive restarts and scale-to-zero!

.USAGE
  1. az login
  2. .\infrastructure\azure\deploy-student.ps1 -ResourceGroup rg-graphmind-student -Location centralindia
#>
param(
    [string]$ResourceGroup = "rg-graphmind-student",
    [string]$Location = "centralindia",
    [string]$AppName = "graphmind-app",
    [string]$EnvName = "cae-graphmind-student",
    [string]$Image = "ghcr.io/sidisgr8/graphmind:latest",
    [switch]$UseAcr
)

$ErrorActionPreference = "Stop"

Write-Host "Checking Azure CLI login..." -ForegroundColor Cyan
$account = az account show --output json | ConvertFrom-Json
Write-Host "Using subscription: $($account.name) ($($account.id))" -ForegroundColor Green

Write-Host "`nCreating resource group $ResourceGroup in $Location..." -ForegroundColor Cyan
az group create --name $ResourceGroup --location $Location --output none

Write-Host "Creating Storage Account & Azure Files share for persistent data (~$0.15/mo)..." -ForegroundColor Cyan
$StorageName = "stgraphmind$(Get-Random -Minimum 10000 -Maximum 99999)"
az storage account create `
    --name $StorageName `
    --resource-group $ResourceGroup `
    --location $Location `
    --sku Standard_LRS `
    --kind StorageV2 `
    --min-tls-version TLS1_2 `
    --allow-blob-public-access false `
    --output none

$StorageKey = az storage account keys list `
    --resource-group $ResourceGroup `
    --account-name $StorageName `
    --query "[0].value" -o tsv

az storage share-rm create `
    --resource-group $ResourceGroup `
    --storage-account $StorageName `
    --name graphmind-data `
    --quota 5 `
    --output none

Write-Host "Creating Azure Container Apps environment ($EnvName)..." -ForegroundColor Cyan
az containerapp env create `
    --name $EnvName `
    --resource-group $ResourceGroup `
    --location $Location `
    --output none

Write-Host "Mounting Azure Files share into Container Apps environment..." -ForegroundColor Cyan
az containerapp env storage set `
    --name $EnvName `
    --resource-group $ResourceGroup `
    --storage-name gmdata `
    --azure-file-account-name $StorageName `
    --azure-file-account-key $StorageKey `
    --azure-file-share-name graphmind-data `
    --access-mode ReadWrite `
    --output none

$JwtSecret = [Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
$CsrfSecret = [Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))

if ($UseAcr) {
    $AcrName = "acrgraphmind$(Get-Random -Minimum 1000 -Maximum 9999)"
    Write-Host "Creating ACR ($AcrName) and building image in Azure (no local Docker needed)..." -ForegroundColor Cyan
    az acr create --resource-group $ResourceGroup --name $AcrName --sku Basic --admin-enabled true --output none
    az acr build --registry $AcrName --image "graphmind:latest" --file infrastructure/docker/fullstack.Dockerfile .
    $Image = "${AcrName}.azurecr.io/graphmind:latest"
    $AcrUser = az acr credential show --name $AcrName --query username -o tsv
    $AcrPass = az acr credential show --name $AcrName --query "passwords[0].value" -o tsv
    $RegistryArgs = @("--registry-server", "${AcrName}.azurecr.io", "--registry-username", $AcrUser, "--registry-password", $AcrPass)
} else {
    $RegistryArgs = @()
}

Write-Host "Deploying Container App ($AppName) with persistent /app/data mount..." -ForegroundColor Cyan
$TempDir = if ($env:TEMP) { $env:TEMP } else { [System.IO.Path]::GetTempPath() }
$YamlPath = Join-Path $TempDir "graphmind-containerapp.yaml"
az containerapp create `
    --name $AppName `
    --resource-group $ResourceGroup `
    --environment $EnvName `
    --image $Image `
    --target-port 8000 `
    --ingress external `
    --min-replicas 0 `
    --max-replicas 1 `
    --cpu 0.5 `
    --memory 1.0Gi `
    @RegistryArgs `
    --env-vars `
        "APP_ENV=production" `
        "LOG_FORMAT=json" `
        "COOKIE_SECURE=true" `
        "COOKIE_SAMESITE=lax" `
        "JWT_SECRET_KEY=$JwtSecret" `
        "CSRF_SECRET_KEY=$CsrfSecret" `
        "DATABASE_URL=sqlite:////app/data/graphmind.db" `
        "SQLITE_JOURNAL_MODE=DELETE" `
        "LOCAL_STORAGE_PATH=/app/data/storage" `
    --output none

# Export, attach persistent volume at /app/data, and apply revision
az containerapp show --name $AppName --resource-group $ResourceGroup --output yaml | Out-File -FilePath $YamlPath -Encoding utf8
$Content = Get-Content -Path $YamlPath -Raw
$VolumeBlock = @"
  template:
    volumes:
      - name: gmdata-vol
        storageType: AzureFile
        storageName: gmdata
"@
$MountBlock = @"
        volumeMounts:
          - volumeName: gmdata-vol
            mountPath: /app/data
"@
$Content = $Content -replace "  template:\r?\n", "$VolumeBlock`n"
$Content = $Content -replace "(?m)^(\s+resources:\r?\n)", "$MountBlock`n`$1"
Set-Content -Path $YamlPath -Value $Content -Encoding utf8
az containerapp update --name $AppName --resource-group $ResourceGroup --yaml $YamlPath --output none
Remove-Item -Force -ErrorAction SilentlyContinue $YamlPath

$Fqdn = az containerapp show --name $AppName --resource-group $ResourceGroup --query properties.configuration.ingress.fqdn -o tsv
Write-Host "Setting FRONTEND_URL / CORS_ORIGINS to https://$Fqdn ..." -ForegroundColor Cyan
az containerapp update `
    --name $AppName `
    --resource-group $ResourceGroup `
    --set-env-vars "FRONTEND_URL=https://$Fqdn" "CORS_ORIGINS=https://$Fqdn" `
    --output none

Write-Host "`n============================================================" -ForegroundColor Green
Write-Host "GraphMind is LIVE at: https://$Fqdn" -ForegroundColor Green
Write-Host "Health check:         https://$Fqdn/api/v1/health/ready" -ForegroundColor Green
Write-Host "Persistent storage:   $StorageName/graphmind-data -> /app/data" -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Green
