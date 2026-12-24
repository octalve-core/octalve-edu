import { Prisma, Role } from "@prisma/client";
import { z } from "zod";
import { ok, fail, unexpected } from "@/lib/api/envelope";
import { validate } from "@/lib/api/validate";
import { withAuth, type TenantAuthContext } from "@/lib/auth/with-auth";
import { listCustomDomains, addCustomDomain, DomainNameError } from "@/lib/domains/service";

const addDomainSchema = z.strictObject({
  domain: z.string().trim().min(4, "Domain is required."),
});

// GET /api/v1/schools/[code]/domains
export const GET = withAuth(
  async (_req, auth: TenantAuthContext) => {
    const domains = await listCustomDomains(auth.tenant.tenantId);
    return ok({ domains });
  },
  {
    tenant: true,
    area: "settings",
    roles: [Role.ADMIN],
  },
);

// POST /api/v1/schools/[code]/domains
export const POST = withAuth(
  validate({ body: addDomainSchema }, async (_req, auth: TenantAuthContext, _ctx: unknown, { body }) => {
    try {
      const customDomain = await addCustomDomain(auth.tenant.tenantId, body.domain);
      return ok({ customDomain }, {}, 201);
    } catch (e: unknown) {
      if (e instanceof DomainNameError) return fail(e.message, 400, "BAD_REQUEST");
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
        return fail("That domain is already registered.", 409, "CONFLICT");
      return unexpected("domains: register", e);
    }
  }),
  {
    tenant: true,
    roles: [Role.ADMIN],
  },
);
