"""Shared pytest setup.

The endpoint tests drive the real app through FastAPI's TestClient. A bare
`TestClient(app)` does NOT run the app's lifespan, and lifespan is where
`Base.metadata.create_all()` happens — so on a fresh database (CI, or a clean
local volume) the tables would not exist and every DB-backed test would fail.

Create the schema once per test session here. `create_all()` only creates
MISSING tables, so this is a harmless no-op against an already-provisioned
dev database.
"""
import pytest

from app import models  # noqa: F401  import registers the models on Base.metadata
from app.db import Base, engine


@pytest.fixture(scope="session", autouse=True)
def _create_schema():
    Base.metadata.create_all(bind=engine)
    yield
