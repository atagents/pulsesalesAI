# start.ps1 — convenience wrapper around docker compose for the AI Voice Sales MVP.
# Usage:
#   .\start.ps1 up           # start core stack (db, backend, dashboard)
#   .\start.ps1 up-voice     # also start LiveKit + voice-agent worker
#   .\start.ps1 down         # stop everything (keep data)
#   .\start.ps1 reset        # stop + wipe Postgres volume (destructive)
#   .\start.ps1 logs         # tail logs from all services
#   .\start.ps1 logs backend # tail one service
#   .\start.ps1 seed         # insert demo leads + sample calls
#   .\start.ps1 ps           # show running containers
#   .\start.ps1 build        # rebuild images without starting
#   .\start.ps1 shell        # open a bash shell inside the backend container

param(
    [Parameter(Position=0)]
    [string]$Command = "help",
    [Parameter(Position=1, ValueFromRemainingArguments=$true)]
    [string[]]$Rest
)

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ScriptDir

function Ensure-Env {
    if (-not (Test-Path ".env")) {
        Write-Host "Creating .env from .env.example..." -ForegroundColor Yellow
        Copy-Item ".env.example" ".env"
    }
}

function Ensure-Docker {
    try { docker info *> $null } catch {
        Write-Host "Docker isn't running. Start Docker Desktop and try again." -ForegroundColor Red
        exit 1
    }
}

switch ($Command) {
    "up" {
        Ensure-Docker; Ensure-Env
        docker compose up -d --build
        Write-Host ""
        Write-Host "Dashboard: http://localhost:3000" -ForegroundColor Green
        Write-Host "API docs:  http://localhost:8000/docs" -ForegroundColor Green
    }
    "up-voice" {
        Ensure-Docker; Ensure-Env
        docker compose --profile voice up -d --build
        Write-Host ""
        Write-Host "Dashboard:    http://localhost:3000" -ForegroundColor Green
        Write-Host "API docs:     http://localhost:8000/docs" -ForegroundColor Green
        Write-Host "LiveKit dev:  ws://localhost:7880" -ForegroundColor Green
    }
    "down" {
        Ensure-Docker
        docker compose --profile voice down
    }
    "reset" {
        Ensure-Docker
        Write-Host "This will DELETE the Postgres volume (all leads + calls)." -ForegroundColor Yellow
        $ans = Read-Host "Type 'yes' to continue"
        if ($ans -eq "yes") {
            docker compose --profile voice down -v
            Write-Host "Volumes removed. Run '.\start.ps1 up' to start fresh." -ForegroundColor Green
        } else {
            Write-Host "Cancelled."
        }
    }
    "logs" {
        Ensure-Docker
        if ($Rest) { docker compose logs -f --tail=200 @Rest }
        else       { docker compose logs -f --tail=200 }
    }
    "seed" {
        Ensure-Docker
        Write-Host "Seeding demo leads + sample calls..." -ForegroundColor Cyan
        docker compose exec backend python scripts/seed.py
    }
    "ps" {
        Ensure-Docker
        docker compose ps
    }
    "build" {
        Ensure-Docker; Ensure-Env
        docker compose build
    }
    "shell" {
        Ensure-Docker
        docker compose exec backend bash
    }
    default {
        Write-Host @"
AI Voice Sales MVP — start.ps1

Commands:
  up          Start core stack (db + backend + dashboard) on http://localhost:3000
  up-voice    Same + LiveKit dev server + voice-agent worker
  down        Stop everything (keeps data)
  reset       Stop + delete the Postgres volume (destructive — asks for confirmation)
  logs [svc]  Tail logs (optionally for one service)
  seed        Insert demo leads + sample calls so the dashboard isn't empty
  ps          List running containers
  build       Rebuild images without starting
  shell       Open a bash shell inside the backend container

Examples:
  .\start.ps1 up
  .\start.ps1 logs backend
  .\start.ps1 seed
"@
    }
}
