[CmdletBinding()]
param(
    [string]$GatewayUrl = "http://127.0.0.1:8080",
    [string]$ApiKey = "",
    [string]$MetricsToken = ""
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Stop-Smoke {
    param([string]$Message)
    [Console]::Error.WriteLine("SMOKE FAIL: $Message")
    exit 1
}

$baseUrl = $GatewayUrl.Trim()
if ($baseUrl -eq "") {
    Stop-Smoke "-GatewayUrl must not be empty."
}
$baseUrl = $baseUrl.TrimEnd("/")
$parsedUri = $null
if (-not [Uri]::TryCreate($baseUrl, [UriKind]::Absolute, [ref]$parsedUri) -or
    ($parsedUri.Scheme -ne "http" -and $parsedUri.Scheme -ne "https")) {
    Stop-Smoke "-GatewayUrl must be an absolute http:// or https:// URL."
}

function Invoke-SmokeRequest {
    param(
        [Parameter(Mandatory = $true)][string]$Method,
        [Parameter(Mandatory = $true)][string]$Path,
        [string]$Body = "",
        [hashtable]$Headers = @{}
    )
    $request = @{
        Method = $Method
        Uri = "$baseUrl$Path"
        Headers = $Headers
        TimeoutSec = 30
        UseBasicParsing = $true
    }
    if ($Body -ne "") {
        $request.ContentType = "application/json"
        $request.Body = $Body
    }
    try {
        return Invoke-WebRequest @request
    } catch {
        $statusCode = "unknown"
        if ($null -ne $_.Exception.Response) {
            try {
                $statusCode = [int]$_.Exception.Response.StatusCode
            } catch {
                $statusCode = "unknown"
            }
        }
        Stop-Smoke "$Method $Path failed (HTTP status: $statusCode)."
    }
}

function ConvertFrom-SmokeJson {
    param(
        [Parameter(Mandatory = $true)][string]$Content,
        [Parameter(Mandatory = $true)][string]$Label
    )
    try {
        return $Content | ConvertFrom-Json
    } catch {
        Stop-Smoke "$Label returned invalid JSON."
    }
}

function Get-SmokeJsonProperty {
    param(
        [Parameter(Mandatory = $true)]$Object,
        [Parameter(Mandatory = $true)][string]$Name
    )
    $property = $Object.PSObject.Properties[$Name]
    if ($null -eq $property) {
        return $null
    }
    return $property.Value
}

function Assert-SmokeTrue {
    param(
        [bool]$Condition,
        [string]$Message
    )
    if (-not $Condition) {
        Stop-Smoke $Message
    }
}

$apiHeaders = @{}
if ($ApiKey -ne "") {
    $apiHeaders["X-API-Key"] = $ApiKey
}

$metricsHeaders = @{}
if ($MetricsToken -ne "") {
    $metricsHeaders["X-Metrics-Token"] = $MetricsToken
}

# 1. GET /health
$healthResponse = Invoke-SmokeRequest -Method "GET" -Path "/health"
Assert-SmokeTrue -Condition ([int]$healthResponse.StatusCode -eq 200) -Message "GET /health returned HTTP $([int]$healthResponse.StatusCode), expected 200."
$healthJson = ConvertFrom-SmokeJson -Content ([string]$healthResponse.Content) -Label "GET /health"
Assert-SmokeTrue -Condition ((Get-SmokeJsonProperty -Object $healthJson -Name "status") -eq "ok") -Message "GET /health status expected 'ok'."
Write-Host "[PASS] GET /health -> 200 (status=ok)"

# 2. GET /metrics (optional token; works unauthenticated when auth is disabled)
$metricsResponse = Invoke-SmokeRequest -Method "GET" -Path "/metrics" -Headers $metricsHeaders
Assert-SmokeTrue -Condition ([int]$metricsResponse.StatusCode -eq 200) -Message "GET /metrics returned HTTP $([int]$metricsResponse.StatusCode), expected 200. If metrics auth is enabled, pass -MetricsToken."
Assert-SmokeTrue -Condition (([string]$metricsResponse.Content) -match '# HELP solguard_http_requests_total ') -Message "GET /metrics response is missing solguard_http_requests_total exposition."
Write-Host "[PASS] GET /metrics -> 200"

# 3. POST /v1/simulate (benign -> Safe)
$benignPayload = '{"snapshot":{"signer_pubkey":"11111111111111111111111111111111","pre_sol_lamports":1000000000,"post_sol_lamports":1000000000,"has_incoming_asset_swap":false,"instructions":[],"cpi_calls":[],"closed_token_accounts":[]},"allowlist":[]}'
$benignResponse = Invoke-SmokeRequest -Method "POST" -Path "/v1/simulate" -Body $benignPayload -Headers $apiHeaders
Assert-SmokeTrue -Condition ([int]$benignResponse.StatusCode -eq 200) -Message "POST /v1/simulate (benign) returned HTTP $([int]$benignResponse.StatusCode), expected 200."
$benignJson = ConvertFrom-SmokeJson -Content ([string]$benignResponse.Content) -Label "POST /v1/simulate (benign)"
Assert-SmokeTrue -Condition ((Get-SmokeJsonProperty -Object $benignJson -Name "severity") -eq "Safe") -Message "POST /v1/simulate (benign) expected severity 'Safe'."
Write-Host "[PASS] POST /v1/simulate (benign) -> 200 (severity=Safe)"

# 4. POST /v1/simulate (critical -> CriticalBlock)
$criticalPayload = '{"snapshot":{"signer_pubkey":"11111111111111111111111111111111","pre_sol_lamports":1000000,"post_sol_lamports":0,"has_incoming_asset_swap":false,"instructions":[],"cpi_calls":[],"closed_token_accounts":[]},"allowlist":[]}'
$criticalResponse = Invoke-SmokeRequest -Method "POST" -Path "/v1/simulate" -Body $criticalPayload -Headers $apiHeaders
Assert-SmokeTrue -Condition ([int]$criticalResponse.StatusCode -eq 200) -Message "POST /v1/simulate (critical) returned HTTP $([int]$criticalResponse.StatusCode), expected 200."
$criticalJson = ConvertFrom-SmokeJson -Content ([string]$criticalResponse.Content) -Label "POST /v1/simulate (critical)"
Assert-SmokeTrue -Condition ((Get-SmokeJsonProperty -Object $criticalJson -Name "severity") -eq "CriticalBlock") -Message "POST /v1/simulate (critical) expected severity 'CriticalBlock'."
Write-Host "[PASS] POST /v1/simulate (critical) -> 200 (severity=CriticalBlock)"

# 5. POST /v1/decode-evaluate
$decodePayload = '{"tx_base64":"AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","allowlist":[]}'
$decodeResponse = Invoke-SmokeRequest -Method "POST" -Path "/v1/decode-evaluate" -Body $decodePayload -Headers $apiHeaders
Assert-SmokeTrue -Condition ([int]$decodeResponse.StatusCode -eq 200) -Message "POST /v1/decode-evaluate returned HTTP $([int]$decodeResponse.StatusCode), expected 200."
$decodeJson = ConvertFrom-SmokeJson -Content ([string]$decodeResponse.Content) -Label "POST /v1/decode-evaluate"
$decodeSeverity = Get-SmokeJsonProperty -Object $decodeJson -Name "severity"
Assert-SmokeTrue -Condition ($decodeSeverity -in @("Safe", "Caution", "CriticalBlock")) -Message "POST /v1/decode-evaluate returned an unexpected severity."
Write-Host "[PASS] POST /v1/decode-evaluate -> 200 (severity=$decodeSeverity)"

# 6. GET /v1/billing/status?account_id=smoke-check (new account defaults to free/active)
$billingResponse = Invoke-SmokeRequest -Method "GET" -Path "/v1/billing/status?account_id=smoke-check" -Headers $apiHeaders
Assert-SmokeTrue -Condition ([int]$billingResponse.StatusCode -eq 200) -Message "GET /v1/billing/status returned HTTP $([int]$billingResponse.StatusCode), expected 200."
$billingJson = ConvertFrom-SmokeJson -Content ([string]$billingResponse.Content) -Label "GET /v1/billing/status"
$billingPlan = Get-SmokeJsonProperty -Object $billingJson -Name "plan"
$billingStatus = Get-SmokeJsonProperty -Object $billingJson -Name "status"
Assert-SmokeTrue -Condition ($billingPlan -eq "free") -Message "GET /v1/billing/status expected plan 'free'."
Assert-SmokeTrue -Condition ($billingStatus -eq "active") -Message "GET /v1/billing/status expected status 'active'."
Write-Host "[PASS] GET /v1/billing/status?account_id=smoke-check -> 200 (plan=free, status=active)"

Write-Host "SMOKE PASS: all SolGuard gateway checks succeeded at $baseUrl."
