# =====================================================================
#  levantar.ps1 — Levanta backend + frontend de SYSACADEMIC (Windows)
#  Uso (PowerShell):  .\levantar.ps1
#  Idempotente: no reinstala lo que ya existe.
#  Resultado:  API  -> http://127.0.0.1:8000/docs
#              Front -> http://localhost:5173
# =====================================================================
$ErrorActionPreference = 'Stop'
$Root = $PSScriptRoot
$Back = Join-Path $Root 'backend'
$Front = Join-Path $Root 'frontend'

Write-Host "`n== SYSACADEMIC - arranque ==" -ForegroundColor Cyan
Write-Host "Raiz: $Root"

# ---------------- 1) Python + venv + dependencias ----------------
if (-not (Get-Command python -ErrorAction SilentlyContinue)) {
    Write-Host "[FALLO] No se encontro 'python' en PATH (instala Python 3.11+ y marcala 'Add to PATH')." -ForegroundColor Red
    Read-Host "Presiona Enter para salir"; exit 1
}
$VenvPy = Join-Path $Back '.venv\Scripts\python.exe'
if (-not (Test-Path $VenvPy)) {
    Write-Host "[..] Creando entorno virtual (.venv)..." -ForegroundColor Yellow
    Push-Location $Back
    python -m venv .venv
    Pop-Location
}
Write-Host "[..] Instalando dependencias del backend..." -ForegroundColor Yellow
& $VenvPy -m pip install --upgrade pip --quiet
& $VenvPy -m pip install -r (Join-Path $Back 'requirements.txt') --quiet
if ($LASTEXITCODE -ne 0) { Write-Host "[FALLO] pip install backend." -ForegroundColor Red; Read-Host "Enter"; exit 1 }

# ---------------- 2) .env ----------------
$EnvFile = Join-Path $Back '.env'
if (-not (Test-Path $EnvFile)) {
    Copy-Item (Join-Path $Back '.env.example') $EnvFile
    Write-Host "[..] .env creado desde .env.example (editalo si tus credenciales difieren)." -ForegroundColor Yellow
}

# ---------------- 3) PostgreSQL ----------------
function Find-PgBin {
    $cands = @(
        "$env:ProgramFiles\PostgreSQL\17\bin",
        "$env:ProgramFiles\PostgreSQL\16\bin",
        "$env:ProgramFiles\PostgreSQL\15\bin",
        (Join-Path $env:ProgramFiles 'PostgreSQL\14\bin'),
        (Join-Path $env:ProgramFiles 'PostgreSQL\13\bin')
    ) | Where-Object { Test-Path (Join-Path $_ 'pg_isready.exe') }
    if ($cands) { return $cands | Select-Object -First 1 }
    $found = (Get-Command pg_isready -ErrorAction SilentlyContinue)
    if ($found) { return Split-Path $found.Source }
    return $null
}
$PgBin = Find-PgBin
if (-not $PgBin) {
    Write-Host "[FALLO] No se encontro PostgreSQL. Instala PostgreSQL 17 en '$env:ProgramFiles\PostgreSQL'." -ForegroundColor Red
    Write-Host "  Step extra: instalar PostgreSQL -> SQL Shell crea la BD (ver README 'Puesta en marcha')."
    Read-Host "Enter"; exit 1
}
& (Join-Path $PgBin 'pg_isready.exe') -h 127.0.0.1 -p 5432 | Out-Null
if ($LASTEXITCODE -ne 0) {
    Write-Host "[..] PostgreSQL no responde. Iniciando el servicio..." -ForegroundColor Yellow
    $svc = Get-Service | Where-Object { $_.Name -like 'postgresql*' -and $_.Status -ne 'Running' } | Select-Object -First 1
    if ($svc) { Start-Service $svc.Name; Write-Host "    Servicio '$($svc.Name)' iniciado." }
    Start-Sleep -Seconds 3
    & (Join-Path $PgBin 'pg_isready.exe') -h 127.0.0.1 -p 5432 | Out-Null
    if ($LASTEXITCODE -ne 0) { Write-Host "[FALLO] PostgreSQL sigue caido. Revisa el servicio." -ForegroundColor Red; Read-Host "Enter"; exit 1 }
    Write-Host "    PostgreSQL listo." -ForegroundColor Green
}

# ---------------- 4) Backend (uvicorn) en background ----------------
$BLog = Join-Path $Back 'server.log'
$pythonExe = $VenvPy
$proc = Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object { $_.CommandLine -match 'uvicorn|app.main:app' } | Select-Object -First 1
if (-not $proc) {
    Write-Host "[..] Arrancando API en 127.0.0.1:8000 ..." -ForegroundColor Yellow
    Push-Location $Back
    Start-Process -FilePath $pythonExe -ArgumentList @('-m','uvicorn','app.main:app','--host','127.0.0.1','--port','8000') `
        -WindowStyle Hidden -RedirectStandardOutput $BLog -RedirectStandardError "$BLog.err"
    Pop-Location
}
# esperar a que /docs responda
$apiUp = $false
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 800
    try { $null = Invoke-WebRequest -Uri 'http://127.0.0.1:8000/docs' -UseBasicParsing -TimeoutSec 2; $apiUp = $true; break } catch {}
}
if ($apiUp) { Write-Host "  [OK] API lista: http://127.0.0.1:8000/docs" -ForegroundColor Green }
else {
    Write-Host "[AVISO] La API no respondio aun. Revisa $BLog. (Las migraciones crean BD+admin al arrancar.)" -ForegroundColor Yellow
    if (Test-Path "$BLog.err") { Get-Content "$BLog.err" -Tail 15 }
}

# ---------------- 5) Frontend (Vite) ----------------
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    Write-Host "[FALLO] No se encontro 'npm' (instala Node.js LTS)." -ForegroundColor Red
} else {
    if (-not (Test-Path (Join-Path $Front 'node_modules'))) {
        Write-Host "[..] Instalando dependencias del frontend (npm install)..." -ForegroundColor Yellow
        Push-Location $Front
        npm install --no-audit --no-fund
        Pop-Location
    }
    $viteProc = Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'vite' } | Select-Object -First 1
    if (-not $viteProc) {
        Write-Host "[..] Arrancando frontend en http://localhost:5173 ..." -ForegroundColor Yellow
        Push-Location $Front
        Start-Process -FilePath 'npm.cmd' -ArgumentList @('run','dev','--','--host') `
            -WindowStyle Hidden -RedirectStandardOutput (Join-Path $Front 'vite.log') -RedirectStandardError (Join-Path $Front 'vite.log.err')
        Pop-Location
    }
    Start-Sleep -Seconds 8
    try { $null = Invoke-WebRequest -Uri 'http://localhost:5173' -UseBasicParsing -TimeoutSec 2; Write-Host "  [OK] Frontend listo: http://localhost:5173" -ForegroundColor Green }
    catch { Write-Host "  [AVISO] Frontend no respondio aun (revisa frontend\vite.log)." -ForegroundColor Yellow }
}

Write-Host "`n== Listo ==" -ForegroundColor Cyan
Write-Host "API    : http://127.0.0.1:8000/docs   (admin / admin123)"
Write-Host "Front  : http://localhost:5173"
Read-Host "Presiona Enter para cerrar esta ventana (los servidores siguen corriendo)"
