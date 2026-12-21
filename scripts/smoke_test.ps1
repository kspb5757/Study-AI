param(
    [string]$BaseUrl = "http://localhost:5000/api",
    [switch]$SkipCoach
)

$ErrorActionPreference = "Stop"

$env:BASE_URL = $BaseUrl
python (Join-Path $PSScriptRoot "..\backend\scripts\smoke_test.py")
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
exit 0

<#

function Invoke-Api {
    param(
        [string]$Method,
        [string]$Path,
        [string]$Token = "",
        $Body = $null
    )
    $headers = @{}
    if ($Token) {
        $headers["Authorization"] = "Bearer $Token"
    }
    $params = @{
        Method  = $Method
        Uri     = "$BaseUrl$Path"
        Headers = $headers
    }
    if ($null -ne $Body) {
        $params["ContentType"] = "application/json"
        $params["Body"] = ($Body | ConvertTo-Json -Depth 6)
    }
    return Invoke-RestMethod @params
}

Write-Host "1) Health check..."
$health = Invoke-Api -Method GET -Path "/health"
if ($health.status -ne "ok") { throw "Health check failed." }

$email = "smoke-$([guid]::NewGuid().ToString('N').Substring(0,8))@example.test"
$password = "smoke-test-pass-123"

Write-Host "2) Register throwaway user..."
$reg = Invoke-Api -Method POST -Path "/auth/register" -Body @{
    name     = "Smoke Tester"
    email    = $email
    password = $password
}
$token = $reg.token
if (-not $token) { throw "Register did not return a token." }

try {
    Write-Host "3) Learning modes (PATCH /auth/me)..."
    foreach ($mode in @("exam", "deep", "beginner")) {
        $updated = Invoke-Api -Method PATCH -Path "/auth/me" -Token $token -Body @{ learningMode = $mode }
        if ($updated.user.learningMode -ne $mode) {
            throw "Expected learningMode '$mode', got '$($updated.user.learningMode)'."
        }
    }

    Write-Host "4) Upload tiny TXT material..."
    $tempFile = [System.IO.Path]::Combine([System.IO.Path]::GetTempPath(), "smoke-notes.txt")
    [System.IO.File]::WriteAllText($tempFile, "Photosynthesis converts light energy into chemical energy inside chloroplasts. Chlorophyll absorbs blue and red light.")
    try {
        Add-Type -AssemblyName System.Net.Http
        $httpClient = New-Object System.Net.Http.HttpClient
        $httpClient.DefaultRequestHeaders.Authorization = New-Object System.Net.Http.AuthenticationHeaderValue("Bearer", $token)
        $form = New-Object System.Net.Http.MultipartFormDataContent
        $bytes = [System.IO.File]::ReadAllBytes($tempFile)
        $fileContent = New-Object System.Net.Http.ByteArrayContent(,$bytes)
        $form.Add($fileContent, "file", "smoke-notes.txt")
        $uploadResp = $httpClient.PostAsync("$BaseUrl/materials/upload", $form).GetAwaiter().GetResult()
        if (-not $uploadResp.IsSuccessStatusCode) {
            throw "Upload failed with HTTP $([int]$uploadResp.StatusCode)"
        }
        $material = ($uploadResp.Content.ReadAsStringAsync().GetAwaiter().GetResult() | ConvertFrom-Json)
        $materialId = $material.id
    } finally {
        if ($httpClient) { $httpClient.Dispose() }
        if (Test-Path $tempFile) { Remove-Item $tempFile -Force }
    }

    Write-Host "5) Material subject PATCH..."
    $patched = Invoke-Api -Method PATCH -Path "/materials/$materialId" -Token $token -Body @{ subject = "Biology" }
    if ($patched.subject -ne "Biology") { throw "Subject update failed." }

    Write-Host "6) Tutor ask (standard + spoken) and conversation cleanup..."
    $tutorRes = Invoke-Api -Method POST -Path "/tutor/ask" -Token $token -Body @{
        materialId = $materialId
        question   = "What does chlorophyll absorb?"
        mode       = "beginner"
        style      = "spoken"
    }
    if (-not $tutorRes.conversationId) { throw "Tutor response missing conversationId." }
    if (-not $tutorRes.spokenText) { throw "Tutor spoken response missing spokenText." }
    $convo = Invoke-Api -Method GET -Path "/tutor/conversations/$($tutorRes.conversationId)" -Token $token
    if ($convo.turns.Count -lt 1) { throw "Conversation did not store turn." }
    Invoke-Api -Method DELETE -Path "/tutor/conversations/$($tutorRes.conversationId)" -Token $token | Out-Null

    Write-Host "7) Exam readiness predict + latest..."
    $examDate = (Get-Date).AddDays(7).ToString("yyyy-MM-dd")
    $pred = Invoke-Api -Method POST -Path "/exam/predict" -Token $token -Body @{
        examDate        = $examDate
        hoursPerDay     = 2
        completedTopics = @()
    }
    if (-not $pred.disclaimer) { throw "Readiness response missing disclaimer." }
    $latest = Invoke-Api -Method GET -Path "/exam/latest" -Token $token
    if ($latest.id -ne $pred.id) { throw "GET /exam/latest did not return latest plan." }

    Write-Host "8) Coach endpoint check..."
    if (-not $SkipCoach) {
        try {
            Invoke-Api -Method GET -Path "/coach" -Token $token | Out-Null
            Write-Host "   Coach endpoint responded."
        } catch {
            Write-Host "   SKIP/NOT IMPLEMENTED: Coach endpoints are not yet implemented in this repo." -ForegroundColor Yellow
        }
    }

    Write-Host "Smoke test completed successfully." -ForegroundColor Green
} finally {
    Write-Host "Cleanup: deleting throwaway user..."
    try { Invoke-Api -Method DELETE -Path "/auth/me" -Token $token | Out-Null } catch { Write-Warning "Cleanup failed: $_" }
}
#>
