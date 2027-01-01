-- A role at a further campus of the school (task 0101, ADR 0019).
-- Additive: one table with its policies, and two triggers. The code from before this migration keeps working on it.

CREATE TABLE public."StaffPost" (
    id text NOT NULL,
    "tenantId" text NOT NULL,
    "userId" text NOT NULL,
    "campusId" text NOT NULL,
    role public."Role" NOT NULL,
    permissions public."Permission"[] DEFAULT ARRAY[]::public."Permission"[] NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT "StaffPost_pkey" PRIMARY KEY (id),
    -- A school administrator has every campus already; a pupil or a parent works at none.
    CONSTRAINT "StaffPost_staff_role" CHECK (role IN ('CAMPUS_ADMIN', 'TEACHING_STAFF', 'NON_TEACHING_STAFF')),
    -- As on the membership ("TenantMembership_permissions_staff_only").
    CONSTRAINT "StaffPost_permissions_staff_only" CHECK (permissions = ARRAY[]::public."Permission"[] OR role IN ('TEACHING_STAFF', 'NON_TEACHING_STAFF'))
);

CREATE UNIQUE INDEX "StaffPost_tenantId_userId_campusId_key" ON public."StaffPost" USING btree ("tenantId", "userId", "campusId");
CREATE INDEX "StaffPost_tenantId_campusId_idx" ON public."StaffPost" USING btree ("tenantId", "campusId");

ALTER TABLE public."StaffPost" ADD CONSTRAINT "StaffPost_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES public."Tenant"(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE public."StaffPost" ADD CONSTRAINT "StaffPost_userId_tenantId_fkey"
    FOREIGN KEY ("userId", "tenantId") REFERENCES public."TenantMembership"("userId", "tenantId") ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE public."StaffPost" ADD CONSTRAINT "StaffPost_tenantId_campusId_fkey"
    FOREIGN KEY ("tenantId", "campusId") REFERENCES public."Campus"("tenantId", id) ON UPDATE CASCADE ON DELETE NO ACTION;

-- Row-level security, as on the membership: read inside the school, or by the person themselves before any school is known (the resolver); written inside the school only.
ALTER TABLE public."StaffPost" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."StaffPost" FORCE ROW LEVEL SECURITY;
CREATE POLICY staff_post_read ON public."StaffPost" FOR SELECT USING ("tenantId" = public.app_tenant_id() OR "userId" = public.app_user_id());
CREATE POLICY staff_post_insert ON public."StaffPost" FOR INSERT WITH CHECK ("tenantId" = public.app_tenant_id());
CREATE POLICY staff_post_update ON public."StaffPost" FOR UPDATE USING ("tenantId" = public.app_tenant_id()) WITH CHECK ("tenantId" = public.app_tenant_id());
CREATE POLICY staff_post_delete ON public."StaffPost" FOR DELETE USING ("tenantId" = public.app_tenant_id());

-- What one row cannot say: a post belongs to somebody whose main role is a staff role, and is never at the campus of that main role. Both sides are held, because either can change.

-- A new or changed post. The lock keeps the membership as it was read until this transaction ends, and waits for a change of it that is already on its way.
CREATE FUNCTION public.staff_post_fits_membership() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  main_role public."Role";
  main_campus text;
BEGIN
  SELECT role, "campusId" INTO main_role, main_campus FROM "TenantMembership"
    WHERE "userId" = NEW."userId" AND "tenantId" = NEW."tenantId" FOR SHARE;
  IF NOT FOUND THEN
    RETURN NEW; -- nothing to compare with: the policy refuses another school's row, and the foreign key a person who is no member
  END IF;
  IF main_role NOT IN ('CAMPUS_ADMIN', 'TEACHING_STAFF', 'NON_TEACHING_STAFF') THEN
    RAISE EXCEPTION 'staff_post_needs_a_staff_member' USING ERRCODE = 'check_violation';
  END IF;
  IF main_campus = NEW."campusId" THEN
    RAISE EXCEPTION 'staff_post_at_the_main_campus' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER staff_post_fits_membership
  BEFORE INSERT OR UPDATE ON public."StaffPost"
  FOR EACH ROW EXECUTE FUNCTION public.staff_post_fits_membership();

-- A main role or main campus that changes: the posts it would contradict are ended first (lib/members, lib/invitations), or the change is refused here.
CREATE FUNCTION public.membership_fits_staff_posts() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "StaffPost"
      WHERE "userId" = NEW."userId" AND "tenantId" = NEW."tenantId"
        AND (NEW.role NOT IN ('CAMPUS_ADMIN', 'TEACHING_STAFF', 'NON_TEACHING_STAFF') OR "campusId" = NEW."campusId")
  ) THEN
    RAISE EXCEPTION 'membership_contradicts_a_staff_post' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER membership_fits_staff_posts
  BEFORE UPDATE OF role, "campusId" ON public."TenantMembership"
  FOR EACH ROW EXECUTE FUNCTION public.membership_fits_staff_posts();

-- No GRANT: the default privileges cover a new table.
