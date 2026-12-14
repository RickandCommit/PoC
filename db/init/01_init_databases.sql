CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

SELECT 'CREATE DATABASE concierge_test'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'concierge_test')\gexec

\connect concierge_test
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
