-- Task 0108 (ADR 0020): access codes for families without an account. Additive: one new table, three columns with safe defaults. Nothing changes until a school turns codes on.

ALTER TABLE public."User" ADD COLUMN "accessCodeOnly" boolean NOT NULL DEFAULT false;
-- An account made for a code is never one that can be signed in to another way, and never the platform's.
ALTER TABLE public."User" ADD CONSTRAINT "User_access_code_only_has_no_other_door"
    CHECK (NOT "accessCodeOnly" OR (email IS NULL AND "passwordHash" IS NULL AND NOT "isPlatformAdmin"));

ALTER TABLE public."SchoolSettings"
  ADD COLUMN "accessCodesForGuardians" boolean NOT NULL DEFAULT false,
  ADD COLUMN "accessCodesForStudents" boolean NOT NULL DEFAULT false;

CREATE TABLE public."AccessCode" (
    id text NOT NULL,
    "tenantId" text NOT NULL,
    "userId" text NOT NULL,
    "studentId" text,
    "guardianId" text,
    "periodId" text NOT NULL,
    "codeHash" text NOT NULL,
    "createdByUserId" text NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "revokedAt" timestamp(3) without time zone,
    CONSTRAINT "AccessCode_pkey" PRIMARY KEY (id),
    CONSTRAINT "AccessCode_one_owner" CHECK (num_nonnulls("studentId", "guardianId") = 1)
);

CREATE UNIQUE INDEX "AccessCode_tenantId_id_key" ON public."AccessCode" ("tenantId", id);
CREATE INDEX "AccessCode_tenantId_studentId_idx" ON public."AccessCode" ("tenantId", "studentId");
CREATE INDEX "AccessCode_tenantId_guardianId_idx" ON public."AccessCode" ("tenantId", "guardianId");
-- One code at a time for each pupil and each guardian.
CREATE UNIQUE INDEX "AccessCode_one_live_student" ON public."AccessCode" ("tenantId", "studentId") WHERE "revokedAt" IS NULL AND "studentId" IS NOT NULL;
CREATE UNIQUE INDEX "AccessCode_one_live_guardian" ON public."AccessCode" ("tenantId", "guardianId") WHERE "revokedAt" IS NULL AND "guardianId" IS NOT NULL;

ALTER TABLE public."AccessCode" ADD CONSTRAINT "AccessCode_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES public."Tenant"(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE public."AccessCode" ADD CONSTRAINT "AccessCode_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE public."AccessCode" ADD CONSTRAINT "AccessCode_tenantId_studentId_fkey"
    FOREIGN KEY ("tenantId", "studentId") REFERENCES public."StudentRecord"("tenantId", id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE public."AccessCode" ADD CONSTRAINT "AccessCode_tenantId_guardianId_fkey"
    FOREIGN KEY ("tenantId", "guardianId") REFERENCES public."GuardianRecord"("tenantId", id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE public."AccessCode" ADD CONSTRAINT "AccessCode_tenantId_periodId_fkey"
    FOREIGN KEY ("tenantId", "periodId") REFERENCES public."AcademicPeriod"("tenantId", id) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE public."AccessCode" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."AccessCode" FORCE ROW LEVEL SECURITY;
CREATE POLICY access_code_read ON public."AccessCode" FOR SELECT USING ("tenantId" = public.app_tenant_id());
CREATE POLICY access_code_insert ON public."AccessCode" FOR INSERT WITH CHECK ("tenantId" = public.app_tenant_id());
CREATE POLICY access_code_update ON public."AccessCode" FOR UPDATE USING ("tenantId" = public.app_tenant_id()) WITH CHECK ("tenantId" = public.app_tenant_id());
CREATE POLICY access_code_delete ON public."AccessCode" FOR DELETE USING ("tenantId" = public.app_tenant_id());

-- A session opened with a code says so, with both columns or neither, and goes when its code row goes.
ALTER TABLE public."Session" ADD COLUMN "familyTenantId" text, ADD COLUMN "familyAccessCodeId" text;
ALTER TABLE public."Session" ADD CONSTRAINT "Session_family_both_or_neither"
    CHECK (("familyTenantId" IS NULL) = ("familyAccessCodeId" IS NULL));
ALTER TABLE public."Session" ADD CONSTRAINT "Session_familyTenantId_familyAccessCodeId_fkey"
    FOREIGN KEY ("familyTenantId", "familyAccessCodeId") REFERENCES public."AccessCode"("tenantId", id) ON UPDATE CASCADE ON DELETE CASCADE;
