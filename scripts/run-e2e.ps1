# Run TimeChat Playwright E2E Test Suite in Isolated Environment
$ErrorActionPreference = "Continue"

Write-Host "=== TimeChat E2E: Starting Isolated Test Environment ==="

# 1. Start PostgreSQL 17 container on port 5434
$pgContainer = "timechat-e2e-postgres"
docker rm -f $pgContainer 2>$null | Out-Null
Write-Host "[1/5] Starting PostgreSQL container on port 5434..."
docker run -d --name $pgContainer -p 5434:5432 -e POSTGRES_DB=timechat_e2e -e POSTGRES_USER=timechat -e POSTGRES_PASSWORD=timechat_e2e_password postgres:17-alpine | Out-Null

# Wait for postgres to be ready
$pgReady = $false
for ($i = 0; $i -lt 30; $i++) {
    $res = docker exec $pgContainer pg_isready -U timechat -d timechat_e2e 2>$null
    if ($res -like "*accepting connections*") {
        $pgReady = $true
        break
    }
    Start-Sleep -Seconds 1
}

if (-not $pgReady) {
    Write-Error "PostgreSQL failed to start in time"
    docker rm -f $pgContainer 2>$null | Out-Null
    exit 1
}
Write-Host "PostgreSQL is ready."

# 2. Start Backend on port 8081
Write-Host "[2/5] Starting Spring Boot backend on port 8081..."
$backendLog = "backend/target/backend-e2e.log"
$backendProc = Start-Process java -ArgumentList @(
    "-Dspring.datasource.url=jdbc:postgresql://localhost:5434/timechat_e2e",
    "-Dspring.datasource.username=timechat",
    "-Dspring.datasource.password=timechat_e2e_password",
    "-Dserver.port=8081",
    "-Dtimechat.cors.allowed-origins=http://localhost:5174,http://localhost:5173",
    "-Dtimechat.scheduler.poll-ms=1000",
    "-Dtimechat.outbox.poll-ms=500",
    "-jar", "backend/target/timechat-backend-0.1.0.jar"
) -PassThru -RedirectStandardOutput $backendLog -RedirectStandardError "backend/target/backend-e2e-err.log"

# Wait for backend healthcheck
$backendReady = $false
for ($i = 0; $i -lt 45; $i++) {
    try {
        $response = Invoke-RestMethod -Uri "http://localhost:8081/actuator/health" -Method Get -TimeoutSec 2 2>$null
        if ($response.status -eq "UP") {
            $backendReady = $true
            break
        }
    } catch {}
    Start-Sleep -Seconds 1
}

if (-not $backendReady) {
    Write-Error "Backend failed to become healthy. Check $backendLog"
    Stop-Process -Id $backendProc.Id -Force 2>$null
    docker rm -f $pgContainer 2>$null | Out-Null
    exit 1
}
Write-Host "Backend is UP on port 8081."

# 3. Start Frontend Vite server on port 5174
Write-Host "[3/5] Starting Vite frontend server on port 5174..."
$env:VITE_BACKEND_PORT = "8081"
$frontendProc = Start-Process cmd.exe -ArgumentList @("/c", "npx", "vite", "--port", "5174", "--strictPort") -WorkingDirectory "frontend" -PassThru -RedirectStandardOutput "frontend/vite-e2e.log" -RedirectStandardError "frontend/vite-e2e-err.log"

$frontendReady = $false
for ($i = 0; $i -lt 25; $i++) {
    try {
        $response = Invoke-WebRequest -Uri "http://localhost:5174" -Method Get -TimeoutSec 2 2>$null
        if ($response.StatusCode -eq 200) {
            $frontendReady = $true
            break
        }
    } catch {}
    Start-Sleep -Seconds 1
}

if (-not $frontendReady) {
    Write-Error "Frontend server failed to start on port 5174"
    Stop-Process -Id $frontendProc.Id -Force 2>$null
    Stop-Process -Id $backendProc.Id -Force 2>$null
    docker rm -f $pgContainer 2>$null | Out-Null
    exit 1
}
Write-Host "Frontend is ready at http://localhost:5174."

# 4. Run Playwright E2E Tests
Write-Host "[4/5] Executing Playwright E2E tests against http://localhost:5174..."
$env:PLAYWRIGHT_BASE_URL = "http://localhost:5174"
npm --prefix frontend run test:e2e
$e2eExitCode = $LASTEXITCODE

# 5. Teardown
Write-Host "[5/5] Cleaning up test processes and containers..."
if ($frontendProc -and -not $frontendProc.HasExited) {
    Stop-Process -Id $frontendProc.Id -Force 2>$null
}
if ($backendProc -and -not $backendProc.HasExited) {
    Stop-Process -Id $backendProc.Id -Force 2>$null
}
docker rm -f $pgContainer 2>$null | Out-Null

Write-Host "=== TimeChat E2E Complete: Exit Code $e2eExitCode ==="
exit $e2eExitCode
