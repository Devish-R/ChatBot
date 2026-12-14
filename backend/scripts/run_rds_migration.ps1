# PowerShell script to safely run the Phase 1 Alembic migration against AWS RDS PostgreSQL.
$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Split-Path -Parent $ScriptDir
$PythonExe = Join-Path $BackendDir ".venv\Scripts\python.exe"
$AlembicExe = Join-Path $BackendDir ".venv\Scripts\alembic.exe"

if (-not (Test-Path $PythonExe)) {
    Write-Error "Virtual environment not found at $BackendDir\.venv. Create it and install requirements.txt first."
    exit 1
}

Push-Location $BackendDir
try {
    Write-Host "1. Ensuring JWT_SECRET_KEY is configured in backend/.env..." -ForegroundColor Cyan
    & $PythonExe "scripts\setup_env.py"
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    Write-Host "2. Verifying AWS RDS PostgreSQL connectivity..." -ForegroundColor Cyan
    & $PythonExe "scripts\check_db_connection.py"
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    Write-Host "3. Applying Alembic migration (upgrade head)..." -ForegroundColor Cyan
    & $AlembicExe upgrade head
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    Write-Host "4. Verifying database schema..." -ForegroundColor Cyan
    & $PythonExe "scripts\verify_db_schema.py"
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    Write-Host "`n[SUCCESS] RDS migration and schema verification completed." -ForegroundColor Green
}
finally {
    Pop-Location
}

