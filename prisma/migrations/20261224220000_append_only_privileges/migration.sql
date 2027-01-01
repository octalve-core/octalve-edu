-- The tables that are only ever added to, in one list (task 0105).
--
-- `app_grant_runtime_privileges()` is what `pnpm db:roles` runs: it gives the application's role `app_user` its rights on every table, and takes back what a table that is only
-- added to must not give (no change, no removal). The migration that makes such a table takes those rights back itself; this function has to know the same tables, because it gives
-- everything first. It now names all of them.
--
-- A new table of this kind: REVOKE in the migration that makes it, and replace this function in the same migration with the table added to the list. The test
-- tests/integration/runtime-privileges.spec.ts compares the two and says which table is missing.
--
-- No table, row or policy changes.

CREATE OR REPLACE FUNCTION public.app_grant_runtime_privileges() RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
  only_added_to text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    RAISE NOTICE 'role app_user does not exist: runtime privileges NOT granted (create it, then run: SELECT app_grant_runtime_privileges())';
    RETURN;
  END IF;
  GRANT USAGE ON SCHEMA public TO app_user;
  GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
  IF to_regclass('public."_prisma_migrations"') IS NOT NULL THEN
    REVOKE ALL ON TABLE public."_prisma_migrations" FROM app_user;
  END IF;
  FOREACH only_added_to IN ARRAY ARRAY[
    'AuditLog',
    'NotificationAuditLog',
    'ProgramAttendanceChange',
    'ProgramAudit',
    'ProgramScoreChange',
    'ProgressEntryRevision',
    'ProgressTemplate',
    'PromotionBatch',
    'PromotionRecord',
    'PromotionReversal',
    'ResultAudit',
    'SettingsChangeAudit',
    'StandingEvent'
  ] LOOP
    IF to_regclass(format('public.%I', only_added_to)) IS NOT NULL THEN
      EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.%I FROM app_user', only_added_to);
    END IF;
  END LOOP;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;
END
$$;

-- Once, so that a database where the earlier version ran is put right.
SELECT public.app_grant_runtime_privileges();
