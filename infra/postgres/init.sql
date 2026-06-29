-- Bootstrap db. Alembic owns the real schema; this only ensures the DB exists
-- and the uuid extension is available.
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
