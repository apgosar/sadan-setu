<#
.SYNOPSIS
    Puts Sadan Setu on Google Cloud Run, or updates it: builds the image, applies the database migrations and deploys.

.DESCRIPTION
    One script for the first deploy and every one after it. It only creates what is missing, so it is safe to run again:

      1. Checks gcloud, the project and that billing is on, and turns on the Google Cloud services it needs
      2. The app's service account (its bucket and secrets only; no key files)
      3. A private Cloud Storage bucket for documents, payment photos and the PDFs sent on WhatsApp
      4. The Neon (PostgreSQL) database: takes its connection string from you once and keeps it in Secret Manager
      5. The secrets in Secret Manager, named "<service>-<NAME>":
           made here once:   NEXTAUTH_SECRET, CRON_SECRET, ADMIN_PASSWORD
           from Neon:        DATABASE_URL (pooled, for the app) and DATABASE_URL_DIRECT (for the migrations)
           given by you:     GEMINI_API_KEY and the Gupshup settings, from environment variables (see below)
      6. Builds the image in Cloud Build (or with Docker on this computer: -LocalBuild) from the current commit
      7. Applies the database migrations (a Cloud Run job on the new image)
      8. Deploys the Cloud Run service and opens it to the public
      9. The first time: creates the platform admin (you), who then adds societies on the Platform page

    The database: create a project at https://console.neon.tech in the region "AWS Asia Pacific (Singapore)" and copy its
    connection string. The script asks for it the first time (what you paste is not shown), or give it, or a new one, with
        $env:NEON_DATABASE_URL = "postgresql://..."

    Optional settings: set them in this PowerShell window before running, and they are stored (replacing an older value):
        $env:GEMINI_API_KEY = "..."                      reads payment screenshots and cheques
        $env:GUPSHUP_API_KEY = "..."; $env:GUPSHUP_SOURCE = "91..."; $env:GUPSHUP_APP_NAME = "..."
        $env:GUPSHUP_TEMPLATE_LOGIN_OTP = "..."          and _MAINTENANCE_BILL, _PAYMENT_RECEIPT, _PAYMENT_REMINDER, _SOCIETY_NOTICE, _REDEV_COMPARISON
    A setting left out keeps its stored value, or stays off (WhatsApp is then simulated; payments are typed in by hand).

    Full guide: docs/DEPLOYMENT_GCP.md

.PARAMETER ProjectId     Google Cloud project id (default "sadan-setu")
.PARAMETER Region        Region for everything (default "asia-southeast1", Singapore: next to the Neon database. Neon has no
                         Mumbai region, and a page makes several database calls, so the app belongs beside the database)
.PARAMETER ServiceName   Cloud Run service name (default "sadan-setu"); also the prefix of its secrets and jobs
.PARAMETER AppUrl        The address people open, e.g. https://app.sadansetu.in (default: Cloud Run's own address)
.PARAMETER AdminMobile   Mobile number of the first platform admin (asked the first time when not given)
.PARAMETER AdminName     Name of the first platform admin
.PARAMETER LocalBuild    Build the image with Docker on this computer instead of Cloud Build
.PARAMETER AllowUncommitted  Deploy even when tracked files have uncommitted changes

.EXAMPLE
    .\deploy-cloudrun.ps1 -AdminMobile 98XXXXXXXX -AdminName "Your Name"
#>

[CmdletBinding()]
param(
    [string]$ProjectId = "sadan-setu",
    [string]$Region = "asia-southeast1",
    [string]$ServiceName = "sadan-setu",
    [string]$BucketName = "",
    [string]$ArtifactRepository = "sadan-setu",
    [string]$AppUrl = "",
    [string]$AdminMobile = "",
    [string]$AdminName = "Platform Admin",
    [switch]$LocalBuild,
    [switch]$AllowUncommitted
)

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Set-Location $PSScriptRoot

function Write-Step { param([string]$Message) Write-Host "`n== $Message" -ForegroundColor Cyan }
function Write-Info { param([string]$Message) Write-Host "   $Message" -ForegroundColor Yellow }
function Write-Ok   { param([string]$Message) Write-Host "   OK  $Message" -ForegroundColor Green }

# Runs gcloud and stops the script when it fails. Only the first words of the command are shown in the error, because some
# commands carry a secret in their arguments.
function Invoke-Gcloud {
    # gcloud prints harmless warnings on stderr: they must not stop the script, only its exit code does
    $previous = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    & gcloud @args
    $code = $LASTEXITCODE
    $ErrorActionPreference = $previous
    if ($code -ne 0) { throw "gcloud $(($args | Select-Object -First 3) -join ' ') failed (exit code $code)" }
}

# True when the gcloud command succeeds; used to ask "does this exist already?" without printing errors
function Test-Gcloud {
    $previous = $ErrorActionPreference
    $ErrorActionPreference = "SilentlyContinue"
    & gcloud @args *> $null
    $ok = ($LASTEXITCODE -eq 0)
    $ErrorActionPreference = $previous
    return $ok
}

# The output of a gcloud query, trimmed ("" when it fails)
function Get-Gcloud {
    $previous = $ErrorActionPreference
    $ErrorActionPreference = "SilentlyContinue"
    $out = & gcloud @args 2> $null
    $ErrorActionPreference = $previous
    if ($LASTEXITCODE -ne 0) { return "" }
    return ("$out").Trim()
}

# Runs a program other than gcloud (git, docker) and stops when it fails
function Invoke-Tool {
    param([string]$Tool, [string[]]$Arguments)
    $previous = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    & $Tool @Arguments
    $code = $LASTEXITCODE
    $ErrorActionPreference = $previous
    if ($code -ne 0) { throw "$Tool $($Arguments | Select-Object -First 2) failed (exit code $code)" }
}

function New-RandomText {
    param([int]$Length = 32)
    $chars = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    $bytes = New-Object byte[] $Length
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    return -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
}

function New-RandomBytes {
    param([int]$Count = 32, [ValidateSet("base64", "hex")][string]$As = "base64")
    $bytes = New-Object byte[] $Count
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    if ($As -eq "hex") { return ([BitConverter]::ToString($bytes) -replace "-", "").ToLower() }
    return [Convert]::ToBase64String($bytes)
}

function Get-SecretName { param([string]$Name) return "$ServiceName-$Name" }
function Test-Secret { param([string]$Name) return (Test-Gcloud secrets describe (Get-SecretName $Name) --project=$ProjectId) }

# Stores a secret's value without a trailing newline (piping a string to gcloud would add one and corrupt the secret)
function Set-SecretValue {
    param([string]$Name, [string]$Value)
    $secret = Get-SecretName $Name
    $file = [IO.Path]::GetTempFileName()
    try {
        [IO.File]::WriteAllText($file, $Value, (New-Object Text.UTF8Encoding($false)))
        if (Test-Gcloud secrets describe $secret --project=$ProjectId) {
            Invoke-Gcloud secrets versions add $secret --data-file=$file --project=$ProjectId --quiet | Out-Null
        } else {
            Invoke-Gcloud secrets create $secret --data-file=$file --replication-policy=automatic --project=$ProjectId --quiet | Out-Null
        }
    } finally {
        Remove-Item $file -Force -ErrorAction SilentlyContinue
    }
}

# Neon's connection string, as copied from its console (with or without the "psql '...'" around it), as the two the app needs:
#   Pooled  for the app: through Neon's pooler (the host ends in -pooler), so several Cloud Run instances share few connections
#   Direct  for "prisma migrate deploy", which needs a connection of its own
# connect_timeout leaves time for a sleeping database to wake; sslaccept=strict makes Prisma check the server's certificate.
# The errors never repeat what was pasted: it holds the password.
function ConvertTo-NeonUrls {
    param([string]$Text)
    if ($Text -notmatch "postgres(?:ql)?://(?<user>[^:@/\s]+):(?<password>[^@/\s]+)@(?<host>[^:/?\s]+)(?::\d+)?/(?<db>[^?\s'`"]+)") {
        throw "That is not a Neon connection string. In the Neon console choose Connect, and copy the text that starts with postgresql://"
    }
    $user = $Matches.user; $password = $Matches.password; $db = $Matches.db
    $hostParts = $Matches.host.ToLower().Split(".", 2)
    if ($hostParts.Count -lt 2 -or -not $hostParts[1].EndsWith(".neon.tech")) { throw "That connection string is not for a Neon database (its address should end in .neon.tech)" }
    if ($password -match '^\*+$') { throw "The password is hidden in that connection string. In the Neon console choose Show password, then copy it again" }
    $endpoint = $hostParts[0] -replace '-pooler$', ''
    $login = "postgresql://${user}:${password}@"
    $ssl = "sslmode=require&sslaccept=strict&connect_timeout=15"
    return @{
        Pooled = "$login$endpoint-pooler.$($hostParts[1])/${db}?$ssl&connection_limit=5&pool_timeout=20"
        Direct = "$login$endpoint.$($hostParts[1])/${db}?$ssl"
        Domain = $hostParts[1]
    }
}

# The settings you give through environment variables. Their values are never printed.
$optionalSettings = @("GEMINI_API_KEY", "GUPSHUP_API_KEY", "GUPSHUP_SOURCE", "GUPSHUP_APP_NAME", "GUPSHUP_TEMPLATE_LOGIN_OTP",
    "GUPSHUP_TEMPLATE_MAINTENANCE_BILL", "GUPSHUP_TEMPLATE_PAYMENT_RECEIPT", "GUPSHUP_TEMPLATE_PAYMENT_REMINDER", "GUPSHUP_TEMPLATE_SOCIETY_NOTICE", "GUPSHUP_TEMPLATE_REDEV_COMPARISON")

# Creates the first platform admin with a Cloud Run job on the app's own image (it has Prisma and bcrypt). The script is
# passed base64-encoded in an environment variable, so no quoting can break it. It does nothing when the database has users.
$createAdminJs = @'
const { PrismaClient } = require('@prisma/client')
const bcrypt = require('bcryptjs')
const prisma = new PrismaClient()
;(async () => {
  if (await prisma.user.count()) { console.log('The database already has users: nothing was changed'); return }
  let mobile = (process.env.ADMIN_MOBILE || '').replace(/\D/g, '')
  if (mobile.length === 12 && mobile.startsWith('91')) mobile = mobile.slice(2)
  if (!/^[6-9]\d{9}$/.test(mobile)) throw new Error('ADMIN_MOBILE is not a 10-digit Indian mobile number')
  const user = await prisma.user.create({
    data: { name: process.env.ADMIN_NAME || 'Platform Admin', mobile, password: await bcrypt.hash(process.env.ADMIN_PASSWORD || '', 12), isPlatformAdmin: true, passwordChangedAt: new Date() },
  })
  console.log('Created the platform admin ' + user.mobile)
})().catch((e) => { console.error(e.message); process.exitCode = 1 }).finally(() => prisma.$disconnect())
'@

try {
    # -- 1. gcloud, project, billing, services ---------------------------------
    Write-Step "Checking Google Cloud access"
    if (-not (Get-Command gcloud -ErrorAction SilentlyContinue)) {
        throw "The Google Cloud SDK (gcloud) is not installed. Get it from https://cloud.google.com/sdk/docs/install"
    }
    $account = Get-Gcloud config get-value account
    if (-not $account -or $account -eq "(unset)") { Invoke-Gcloud auth login; $account = Get-Gcloud config get-value account }
    Write-Info "Signed in as $account"
    if (-not (Test-Gcloud projects describe $ProjectId)) {
        throw "Project '$ProjectId' was not found, or you have no access to it. Create it at https://console.cloud.google.com/projectcreate or pass -ProjectId"
    }
    $projectNumber = Get-Gcloud projects describe $ProjectId --format="value(projectNumber)"
    if ((Get-Gcloud billing projects describe $ProjectId --format="value(billingEnabled)") -ne "True") {
        throw "Billing is off for '$ProjectId'. Switch it on at https://console.cloud.google.com/billing/linkedaccount?project=$ProjectId"
    }
    if (-not $AppUrl) { $AppUrl = "https://$ServiceName-$projectNumber.$Region.run.app" } # Cloud Run's address is known before the first deploy
    $AppUrl = $AppUrl.TrimEnd("/")
    Write-Ok "Project $ProjectId ($projectNumber), region $Region, address $AppUrl"

    # The image is named after the commit, so what runs can always be traced back to the code
    $sha = (& git rev-parse --short HEAD).Trim()
    if (-not $sha) { throw "This folder is not a git checkout" }
    $dirty = (& git status --porcelain) # new files count too: they would be built into the image
    if ($dirty -and -not $AllowUncommitted) { throw "There are uncommitted changes. Commit them first (or pass -AllowUncommitted)" }
    $tag = if ($dirty) { "$sha-$(Get-Date -Format 'yyyyMMddHHmm')" } else { $sha }

    Write-Step "Turning on the Google Cloud services"
    Invoke-Gcloud services enable run.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com `
        secretmanager.googleapis.com storage.googleapis.com iam.googleapis.com iamcredentials.googleapis.com logging.googleapis.com --project=$ProjectId
    Write-Ok "Services enabled"

    # -- 2. The app's service account ---------------------------------------------
    Write-Step "Service account for the app"
    $runSaId = "$ServiceName-run"
    $runSa = "$runSaId@$ProjectId.iam.gserviceaccount.com"
    if (-not (Test-Gcloud iam service-accounts describe $runSa --project=$ProjectId)) {
        Invoke-Gcloud iam service-accounts create $runSaId --display-name="Sadan Setu (Cloud Run)" --project=$ProjectId | Out-Null
        Start-Sleep -Seconds 10 # a new service account takes a moment to be usable in policies
    }
    Invoke-Gcloud projects add-iam-policy-binding $ProjectId --member="serviceAccount:$runSa" --role=roles/logging.logWriter --condition=None --quiet | Out-Null
    # The bill and receipt PDFs reach WhatsApp as signed links to the bucket. Without a key file, the app signs them through
    # Google's IAM service as itself, which needs this permission on its own account.
    Invoke-Gcloud iam service-accounts add-iam-policy-binding $runSa --member="serviceAccount:$runSa" --role=roles/iam.serviceAccountTokenCreator --project=$ProjectId --quiet | Out-Null
    Write-Ok "$runSa (logs, signs its own file links)"

    # -- 3. Cloud Storage ---------------------------------------------------------
    Write-Step "Cloud Storage bucket for documents"
    if (-not $BucketName) { $BucketName = "$ServiceName-files" }
    if (-not (Test-Gcloud storage buckets describe "gs://$BucketName" --project=$ProjectId)) {
        if (-not (Test-Gcloud storage buckets create "gs://$BucketName" --location=$Region --uniform-bucket-level-access --public-access-prevention --project=$ProjectId)) {
            $BucketName = "$BucketName-$ProjectId" # bucket names are global: the first name may belong to someone else
            if (-not (Test-Gcloud storage buckets describe "gs://$BucketName" --project=$ProjectId)) {
                Invoke-Gcloud storage buckets create "gs://$BucketName" --location=$Region --uniform-bucket-level-access --public-access-prevention --project=$ProjectId
            }
        }
    }
    Invoke-Gcloud storage buckets add-iam-policy-binding "gs://$BucketName" --member="serviceAccount:$runSa" --role=roles/storage.objectAdmin --project=$ProjectId --quiet | Out-Null
    Write-Ok "gs://$BucketName (private)"

    # -- 4. The Neon database ---------------------------------------------------------
    Write-Step "Neon database"
    $neon = "$env:NEON_DATABASE_URL"
    if (-not $neon -and -not ((Test-Secret "DATABASE_URL") -and (Test-Secret "DATABASE_URL_DIRECT"))) {
        $secure = Read-Host "Neon connection string (Neon console > Connect; it is not shown as you paste)" -AsSecureString
        $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        try { $neon = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
        if (-not $neon) { throw "The Neon connection string is needed. Create a project at https://console.neon.tech, then run this again" }
    }
    if ($neon) {
        $urls = ConvertTo-NeonUrls $neon
        Set-SecretValue "DATABASE_URL" $urls.Pooled
        Set-SecretValue "DATABASE_URL_DIRECT" $urls.Direct
        Write-Ok "Connection stored ($($urls.Domain))"
        if ($Region -eq "asia-southeast1" -and $urls.Domain -notmatch '(^|\.)ap-southeast-1\.') {
            Write-Info "This database is not in Singapore, where the app runs: pages will be slow. A Neon project's region cannot be changed later"
        }
    } else {
        Write-Ok "Using the stored connection"
    }

    # -- 5. Secrets -------------------------------------------------------------------
    Write-Step "Secrets in Secret Manager"
    if (-not (Test-Secret "NEXTAUTH_SECRET")) { Set-SecretValue "NEXTAUTH_SECRET" (New-RandomBytes 32 "base64") }
    if (-not (Test-Secret "CRON_SECRET"))     { Set-SecretValue "CRON_SECRET" (New-RandomBytes 32 "hex") }
    if (-not (Test-Secret "ADMIN_PASSWORD")) {
        do { $pw = New-RandomText 20 } until ($pw -cmatch '[A-Za-z]' -and $pw -match '[0-9]') # the app's password rule
        Set-SecretValue "ADMIN_PASSWORD" $pw
    }
    $secrets = @("DATABASE_URL", "NEXTAUTH_SECRET", "CRON_SECRET")
    foreach ($name in $optionalSettings) {
        $value = [Environment]::GetEnvironmentVariable($name)
        if ($value) { Set-SecretValue $name $value.Trim(); Write-Info "$name stored" }
        if (Test-Secret $name) { $secrets += $name }
    }
    foreach ($name in ($secrets + "DATABASE_URL_DIRECT" + "ADMIN_PASSWORD")) {
        Invoke-Gcloud secrets add-iam-policy-binding (Get-SecretName $name) --member="serviceAccount:$runSa" --role=roles/secretmanager.secretAccessor --project=$ProjectId --quiet | Out-Null
    }
    $whatsApp = $secrets -contains "GUPSHUP_API_KEY"
    if (-not ($secrets -contains "GEMINI_API_KEY")) { Write-Info "No GEMINI_API_KEY: payment photos are kept, but the details are typed in by hand" }
    if (-not $whatsApp) { Write-Info "No Gupshup settings: WhatsApp messages are simulated, and only the platform admin (with the password) can sign in" }
    Write-Ok "Secrets: $(($secrets | ForEach-Object { Get-SecretName $_ }) -join ', ')"

    # -- 6. The image -----------------------------------------------------------------
    Write-Step "Building the image ($tag)"
    if (-not (Test-Gcloud artifacts repositories describe $ArtifactRepository --location=$Region --project=$ProjectId)) {
        Invoke-Gcloud artifacts repositories create $ArtifactRepository --repository-format=docker --location=$Region --description="Sadan Setu images" --project=$ProjectId
        # Each image is about 1 GB and storage is charged: keep the last 5, and delete older ones after 30 days
        $policy = [IO.Path]::GetTempFileName()
        try {
            [IO.File]::WriteAllText($policy, '[{"name":"keep-recent","action":{"type":"Keep"},"mostRecentVersions":{"keepCount":5}},{"name":"delete-old","action":{"type":"Delete"},"condition":{"olderThan":"30d"}}]', (New-Object Text.UTF8Encoding($false)))
            Invoke-Gcloud artifacts repositories set-cleanup-policies $ArtifactRepository --location=$Region --policy=$policy --no-dry-run --project=$ProjectId --quiet | Out-Null
        } finally {
            Remove-Item $policy -Force -ErrorAction SilentlyContinue
        }
    }
    $image = "$Region-docker.pkg.dev/$ProjectId/$ArtifactRepository/${ServiceName}:$tag"
    if ($LocalBuild) {
        Invoke-Gcloud auth configure-docker "$Region-docker.pkg.dev" --quiet
        Invoke-Tool docker @("build", "--build-arg", "BUILD_SHA=$sha", "-t", $image, ".")
        Invoke-Tool docker @("push", $image)
    } else {
        # Cloud Build's own account pushes the image: make sure it may (some projects do not give it this by default)
        $buildSa = (Get-Gcloud builds get-default-service-account --project=$ProjectId --format="value(serviceAccountEmail)") -replace '^.*/serviceAccounts/', ''
        if ($buildSa) {
            Invoke-Gcloud artifacts repositories add-iam-policy-binding $ArtifactRepository --location=$Region --member="serviceAccount:$buildSa" --role=roles/artifactregistry.writer --project=$ProjectId --quiet | Out-Null
            foreach ($role in @("roles/logging.logWriter", "roles/storage.objectViewer")) {
                Invoke-Gcloud projects add-iam-policy-binding $ProjectId --member="serviceAccount:$buildSa" --role=$role --condition=None --quiet | Out-Null
            }
        }
        Write-Info "Uploading the code to Cloud Build (the build takes about 5-10 minutes)"
        Invoke-Gcloud builds submit --config=cloudbuild.yaml --substitutions="_IMAGE=$image,_BUILD_SHA=$sha" --project=$ProjectId .
    }
    Write-Ok $image

    # -- 7. Database migrations ---------------------------------------------------------
    Write-Step "Database migrations"
    Invoke-Gcloud run jobs deploy "$ServiceName-migrate" --image=$image --region=$Region --project=$ProjectId `
        --service-account=$runSa --set-secrets="DATABASE_URL=$(Get-SecretName 'DATABASE_URL_DIRECT'):latest" `
        --set-env-vars="CHECKPOINT_DISABLE=1,PRISMA_HIDE_UPDATE_MESSAGE=1" `
        --command=node --args="node_modules/prisma/build/index.js,migrate,deploy" `
        --max-retries=0 --task-timeout=600 --quiet | Out-Null
    Invoke-Gcloud run jobs execute "$ServiceName-migrate" --region=$Region --project=$ProjectId --wait | Out-Null
    Write-Ok "Migrations applied"

    # -- 8. The service ------------------------------------------------------------------
    Write-Step "Deploying the service"
    # Every setting is given here (--set-env-vars and --set-secrets replace them all), so the service never drifts from this
    # script. WhatsApp messages go out just after a request is answered, so with WhatsApp on the CPU must not be throttled
    # between requests (the service still scales to zero when nobody uses it).
    $secretFlags = ($secrets | ForEach-Object { "$_=$(Get-SecretName $_):latest" }) -join ","
    $cpu = if ($whatsApp) { "--no-cpu-throttling" } else { "--cpu-throttling" }
    Invoke-Gcloud run deploy $ServiceName --image=$image --region=$Region --project=$ProjectId `
        --service-account=$runSa --execution-environment=gen2 `
        --memory=2Gi --cpu=1 --cpu-boost $cpu --min-instances=0 --max-instances=3 --timeout=300 `
        --set-env-vars="STORAGE_PROVIDER=gcs,GCS_BUCKET_NAME=$BucketName,APP_URL=$AppUrl,NEXTAUTH_URL=$AppUrl,AUTH_TRUST_HOST=true" `
        --set-secrets=$secretFlags --quiet
    Invoke-Gcloud run services add-iam-policy-binding $ServiceName --region=$Region --member=allUsers --role=roles/run.invoker --project=$ProjectId --quiet | Out-Null
    Write-Ok "Deployed and open to the public (people still have to sign in)"

    # -- 9. The first platform admin --------------------------------------------------------
    $adminJob = "$ServiceName-admin"
    if ($AdminMobile -or -not (Test-Gcloud run jobs describe $adminJob --region=$Region --project=$ProjectId)) {
        Write-Step "First platform admin"
        if (-not $AdminMobile) { $AdminMobile = Read-Host "Your mobile number (you sign in with it as the platform admin)" }
        $script = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($createAdminJs))
        Invoke-Gcloud run jobs deploy $adminJob --image=$image --region=$Region --service-account=$runSa `
            --set-secrets="DATABASE_URL=$(Get-SecretName 'DATABASE_URL'):latest,ADMIN_PASSWORD=$(Get-SecretName 'ADMIN_PASSWORD'):latest" `
            --set-env-vars="ADMIN_MOBILE=$AdminMobile,ADMIN_NAME=$AdminName,S=$script" `
            --command=node --args="-e,eval(atob(process.env.S))" --max-retries=0 --task-timeout=300 --project=$ProjectId --quiet | Out-Null
        Invoke-Gcloud run jobs execute $adminJob --region=$Region --wait --project=$ProjectId | Out-Null
        Write-Ok "Done (it changes nothing when the database already has users)"
    }

    # -- Health -----------------------------------------------------------------------------
    Write-Step "Checking the site"
    $health = $null
    for ($i = 0; $i -lt 18; $i++) {
        try { $health = Invoke-RestMethod -Uri "$AppUrl/api/health" -TimeoutSec 60; break }
        catch { if ($i -eq 0) { Write-Info "Waiting for the site to answer" }; Start-Sleep -Seconds 10 }
    }
    if ($health) { Write-Ok "Health: $($health.status), version $($health.version), build $($health.build)" }
    else { Write-Info "The health check did not answer yet; open $AppUrl/api/health in a minute" }

    Write-Host "`n== DONE: $AppUrl" -ForegroundColor Green
    Write-Host "   Sign in with your mobile number. The first password is in Secret Manager; read it with:" -ForegroundColor Yellow
    Write-Host "   gcloud secrets versions access latest --secret=$(Get-SecretName 'ADMIN_PASSWORD') --project=$ProjectId" -ForegroundColor White
} catch {
    Write-Host "`n   FAILED: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
