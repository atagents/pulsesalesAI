import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .db import Base, engine
from . import models  # noqa: F401  ensure models are registered
from .routers import leads, calls, webhooks, workflows, analytics, users

# Send our own loggers to stdout at INFO so `docker compose logs backend` shows
# webhook traffic. Uvicorn already configures the root logger; this just adds a
# handler for the "pulsesales" namespace if one isn't there.
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logging.getLogger("pulsesales").setLevel(logging.INFO)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Quick-start: auto-create tables on boot. For real envs use Alembic migrations.
    Base.metadata.create_all(bind=engine)

    # Lightweight column-level migrations for fields added after initial schema.
    # `create_all` only creates missing TABLES, not missing COLUMNS, so any new
    # field on an existing table needs an explicit ADD COLUMN. Idempotent via
    # IF NOT EXISTS so it's safe on every boot.
    from sqlalchemy import text
    with engine.begin() as conn:
        conn.execute(text(
            "ALTER TABLE leads ADD COLUMN IF NOT EXISTS voice_tier VARCHAR(20)"
        ))
        # Voice-metric columns added in 0.12 — backfill existing `calls` tables.
        for ddl in (
            "ALTER TABLE calls ADD COLUMN IF NOT EXISTS ttfa_ms INTEGER",
            "ALTER TABLE calls ADD COLUMN IF NOT EXISTS avg_response_ms INTEGER",
            "ALTER TABLE calls ADD COLUMN IF NOT EXISTS turn_count INTEGER",
            "ALTER TABLE calls ADD COLUMN IF NOT EXISTS metrics JSON",
        ):
            conn.execute(text(ddl))
    yield


app = FastAPI(
    title="PulseSales API",
    version="0.1.0",
    description="PulseSales backend — CRM + workflows + AI voice sales agents.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root():
    return {
        "name": "PulseSales API",
        "status": "ok",
        "health": "/health",
        "docs": "/docs",
    }


@app.get("/health")
def health():
    return {"ok": True}


app.include_router(leads.router)
app.include_router(calls.router)
app.include_router(webhooks.router)
app.include_router(workflows.router)
app.include_router(analytics.router)
app.include_router(users.router)
app.include_router(users.auth_router)
