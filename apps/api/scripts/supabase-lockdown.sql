-- NLAMS on Supabase: close Supabase's auto-generated Data API (PostgREST) over the NLAMS tables.
--
-- Why: Supabase grants its public roles `anon` and `authenticated` full rights on every table in
-- schema `public`, and exposes them over HTTPS to anyone holding the project's (public) anon key.
-- NLAMS never uses that API: all access goes through the NestJS API, which connects as the table
-- owner. Run this after every `prisma migrate deploy` on a Supabase database (it is idempotent).
--
-- Supabase only: the roles anon / authenticated / service_role do not exist on a plain PostgreSQL,
-- which is why this is not a Prisma migration.

BEGIN;

REVOKE ALL ON ALL TABLES    IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES    FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;

-- Defence in depth: row-level security with no policies denies every non-owner role.
-- The table owner (the role NLAMS connects as) is not affected, because RLS is not FORCEd.
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;

COMMIT;
