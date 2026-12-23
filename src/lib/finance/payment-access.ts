import { isAuthorized, type Holder } from "@/lib/auth/authorize";

// Who the two payment routes of an invoice answer, for a screen that offers them: a button is shown only to a person the route behind it would let in. The routes decide; these say the same
// thing first, so a change to a route's roles is made here too. Pure (types only from Prisma): the browser may import it.

/// `POST .../finance/invoices/[id]/pay`: every role but a campus administrator's. No permission opens it.
export const canPayOnline = (member: Holder): boolean =>
  isAuthorized(member, { roles: ["ADMIN", "TEACHING_STAFF", "NON_TEACHING_STAFF", "PARENT", "STUDENT"] });

/// `POST .../finance/invoices/[id]/manual-payment`: the school's administrator, a campus administrator (the route then checks that the pupil is of their campus) and anyone who holds the finance
/// permission.
export const canRecordPayment = (member: Holder): boolean =>
  isAuthorized(member, { roles: ["ADMIN", "CAMPUS_ADMIN"], permissions: ["CAN_MANAGE_FINANCE"] });
