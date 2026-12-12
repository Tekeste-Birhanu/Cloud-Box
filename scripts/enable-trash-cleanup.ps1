param(
  [Parameter(Mandatory = $true)]
  [ValidateNotNullOrEmpty()]
  [string]$ProjectId,

  [Parameter(Mandatory = $true)]
  [ValidateNotNullOrEmpty()]
  [string]$Region,

  [Parameter(Mandatory = $true)]
  [ValidateNotNullOrEmpty()]
  [string]$ApiServiceName
)

$ErrorActionPreference = 'Stop'
$jobName = 'cloudbox-trash-cleanup'
$serviceAccountId = 'cloudbox-trash-cleanup'
$serviceAccountEmail = "$serviceAccountId@$ProjectId.iam.gserviceaccount.com"

if (-not (Get-Command gcloud -ErrorAction SilentlyContinue)) {
  throw 'Google Cloud CLI (gcloud) is required. Install it and sign in, then rerun this script.'
}

function Invoke-Gcloud {
  param([Parameter(Mandatory = $true)][string[]]$CommandArgs)
  & gcloud @CommandArgs
  if ($LASTEXITCODE -ne 0) {
    throw "Google Cloud setup failed while running: gcloud $($CommandArgs -join ' ')"
  }
}

Invoke-Gcloud -CommandArgs @('services', 'enable', 'run.googleapis.com', 'cloudscheduler.googleapis.com', '--project', $ProjectId)

$serviceUrl = (& gcloud run services describe $ApiServiceName --project $ProjectId --region $Region --format='value(status.url)').Trim()
if ($LASTEXITCODE -ne 0 -or -not $serviceUrl.StartsWith('https://')) {
  throw 'Could not find the HTTPS URL for the CloudBox API service. Check the project, region, and service name.'
}
$cleanupUrl = "$serviceUrl/api/internal/maintenance/cleanup"

& gcloud iam service-accounts describe $serviceAccountEmail --project $ProjectId *> $null
if ($LASTEXITCODE -ne 0) {
  Invoke-Gcloud -CommandArgs @('iam', 'service-accounts', 'create', $serviceAccountId, '--project', $ProjectId, '--display-name', 'CloudBox Trash cleanup')
}

Invoke-Gcloud -CommandArgs @('run', 'services', 'add-iam-policy-binding', $ApiServiceName, '--project', $ProjectId, '--region', $Region, '--member', "serviceAccount:$serviceAccountEmail", '--role', 'roles/run.invoker')
Invoke-Gcloud -CommandArgs @('run', 'services', 'update', $ApiServiceName, '--project', $ProjectId, '--region', $Region, '--update-env-vars', "MAINTENANCE_SERVICE_ACCOUNT_EMAIL=$serviceAccountEmail,MAINTENANCE_OIDC_AUDIENCE=$serviceUrl")

& gcloud scheduler jobs describe $jobName --project $ProjectId --location $Region *> $null
$jobExists = $LASTEXITCODE -eq 0
$jobAction = if ($jobExists) { 'update' } else { 'create' }
Invoke-Gcloud -CommandArgs @('scheduler', 'jobs', $jobAction, 'http', $jobName, '--project', $ProjectId, '--location', $Region, '--schedule', '0 * * * *', '--time-zone', 'Africa/Nairobi', '--uri', $cleanupUrl, '--http-method', 'POST', '--message-body', '{}', '--oidc-service-account', $serviceAccountEmail, '--oidc-token-audience', $serviceUrl, '--attempt-deadline', '1800s')

Write-Host "Trash cleanup is scheduled hourly for $cleanupUrl."
Write-Host "The API trusts $serviceAccountEmail with audience $serviceUrl."
