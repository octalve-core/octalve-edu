import { ClosedPage } from "@/components/shell/Elsewhere";

// The 403 view (rendered by `forbidden()` — lib/tenant/page-tenant.ts): signed in, but this school isn't yours, or your
// role in it does not open this page. It deliberately names nothing: not the school, not whether it exists. "No such school"
// and "not a member of it" look exactly the same, so the page cannot be used to find out which schools exist. Somebody who
// holds a role at another campus of the same school is offered the page there, from their own list of places.
export default function Forbidden() {
  return <ClosedPage />;
}
