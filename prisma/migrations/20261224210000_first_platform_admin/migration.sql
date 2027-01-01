-- The first platform administrator of an installation that holds several schools (task 0096, ADR 0016 as amended on 2026-12-24).
-- Additive: two functions and one trigger. No table changes, and the code from before this migration keeps working on it.

-- 1. `User.isPlatformAdmin` is changed by the owner of the tables alone: the operator scripts, and the function below, which runs as the owner. The application's own account writes every
--    other column of a person, and never this one.
CREATE FUNCTION public.guard_platform_admin_flag() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  changed boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    changed := NEW."isPlatformAdmin";
  ELSE
    changed := NEW."isPlatformAdmin" IS DISTINCT FROM OLD."isPlatformAdmin";
  END IF;
  IF changed AND NOT pg_has_role(current_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'USAGE') THEN
    RAISE EXCEPTION 'platform_admin_flag_guarded' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER user_platform_admin_guard
  BEFORE INSERT OR UPDATE ON public."User"
  FOR EACH ROW EXECUTE FUNCTION public.guard_platform_admin_flag();

-- 2. The one-time set-up of an EMPTY installation: the first account, a platform administrator, and the row that says so in the platform's own log, together or not at all. It refuses once the
--    set-up is recorded as done or any account exists. The set-up token is the application's to check (src/app/api/v1/setup/route.ts).
CREATE FUNCTION public.platform_first_admin(p_name text, p_email text, p_password_hash text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  new_id text := 'p' || replace(gen_random_uuid()::text, '-', '');
BEGIN
  IF length(trim(COALESCE(p_name, ''))) = 0 OR length(trim(COALESCE(p_email, ''))) = 0 OR COALESCE(p_password_hash, '') !~ '^[$]2[aby][$]' THEN
    RAISE EXCEPTION 'platform_invalid_input' USING ERRCODE = '22023';
  END IF;
  -- One at a time: the row is held until this transaction ends, so the second of two requests at once sees what the first left.
  INSERT INTO "SystemSettings" (id, "setupComplete") VALUES ('global', false) ON CONFLICT (id) DO NOTHING;
  PERFORM 1 FROM "SystemSettings" WHERE id = 'global' FOR UPDATE;
  IF EXISTS (SELECT 1 FROM "SystemSettings" WHERE id = 'global' AND "setupComplete") OR EXISTS (SELECT 1 FROM "User") THEN
    RAISE EXCEPTION 'platform_already_set_up' USING ERRCODE = '23514';
  END IF;
  UPDATE "SystemSettings" SET "setupComplete" = true WHERE id = 'global';
  INSERT INTO "User" (id, name, email, "passwordHash", "isPlatformAdmin", "updatedAt")
    VALUES (new_id, trim(p_name), lower(trim(p_email)), p_password_hash, true, now());
  INSERT INTO "PlatformAuditLog" (id, "actorUserId", action, "beforeValue", "afterValue", reason)
    VALUES ('p' || replace(gen_random_uuid()::text, '-', ''), new_id, 'PLATFORM_ADMIN_GRANTED',
            jsonb_build_object('isPlatformAdmin', false), jsonb_build_object('isPlatformAdmin', true), 'First set-up (/setup)');
  RETURN new_id;
END
$$;
