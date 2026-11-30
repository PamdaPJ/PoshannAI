# PoshannAI Development Startup Script
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Starting PoshannAI Backend (FastAPI on http://127.0.0.1:8000)..." -ForegroundColor Green
$BackendProc = Start-Process -FilePath "$Root\backend\.venv\Scripts\python.exe" `
    -ArgumentList "-m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000" `
    -WorkingDirectory "$Root\backend" -PassThru

Write-Host "Starting PoshannAI Frontend (Vite on http://localhost:5173)..." -ForegroundColor Green
$FrontendProc = Start-Process -FilePath "npm.cmd" `
    -ArgumentList "run dev" `
    -WorkingDirectory "$Root\frontend" -PassThru

Write-Host "PoshannAI is running! Press Ctrl+C or close windows to stop." -ForegroundColor Cyan
Write-Host "Frontend: http://localhost:5173"
Write-Host "API Docs: http://127.0.0.1:8000/docs"

try {
    Wait-Process -Id $BackendProc.Id, $FrontendProc.Id
} finally {
    if (!$BackendProc.HasExited) { Stop-Process -Id $BackendProc.Id -Force }
    if (!$FrontendProc.HasExited) { Stop-Process -Id $FrontendProc.Id -Force }
}
