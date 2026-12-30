-- Run with psql as the database owner or administrator.
-- Example: psql -v ON_ERROR_STOP=1 -v runtime_password='...' -v migrator_password='...' -f postgres_roles.sql
-- These roles are intentionally separate from the postgres superuser.

DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'transformer_runtime') THEN
        CREATE ROLE transformer_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT PASSWORD :'runtime_password';
    END IF;
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'transformer_migrator') THEN
        CREATE ROLE transformer_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE INHERIT PASSWORD :'migrator_password';
    END IF;
END
$$;

GRANT CONNECT ON DATABASE transformer_fsp TO transformer_runtime, transformer_migrator;
GRANT USAGE ON SCHEMA public TO transformer_runtime, transformer_migrator;

-- Run this section after migrations have created the tables. The runtime role
-- receives DML only; it cannot create/drop tables, roles, or databases.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO transformer_runtime;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO transformer_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO transformer_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO transformer_runtime;
