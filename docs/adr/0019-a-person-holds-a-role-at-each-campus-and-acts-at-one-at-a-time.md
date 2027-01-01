# 0019 — A person can hold a role at each of several campuses, and acts at one of them at a time

Status: Accepted
Decided by: the maintainer, first that "a school can have a staff connected to multiple branches", with a role at each, then, asked whether they accept the design below, "yes, go ahead with one campus at a time" · Date: 2026-12-24
Recorded: 2026-12-24 (drafted by an agent)

## Context

A person has one membership in a school: one role, and at most one campus (`TenantMembership`, unique on the person and the school). A school with several campuses has people who work at more than one: a teacher with classes at two campuses, or somebody who runs one campus and teaches at another. Today they need the whole school or a second account.

Three facts decide what is practical:

- Thirteen foreign keys point at the pair (person, school) of that one row: staff, pupil and guardian records, program staff, the scopes of a results approver, and who wrote, reviewed or set something in the question bank and the settings.
- About 160 lines in 86 files read the acting member's one campus. Every campus limit is in that code; row-level security separates schools only (ADR 0001).
- For the person who makes the request, both come from one place, `resolveTenant`.

## Decision

- **The membership stays one row per person and school.** It says that the person belongs to the school, holds their standing, and keeps their main role and campus.
- **A further campus is a post:** a new table `StaffPost` (person, school, campus, role, permissions), at most one for each campus, never for the campus of the main role. A post is a staff role: campus administrator, teacher or non-teaching staff. A school administrator needs none, and pupils and parents have none. Keys and row-level security as for every table (ADR 0001).
- **A request acts at one post.** `resolveTenant` reads the person's posts, takes the one that is asked for, and answers with its role, campus and permissions in the shape it has today. So every existing check keeps its meaning, and a person who runs South and teaches at North is, in any one request, one or the other.
- **The post is in the address.** `/schools/<code>` is the main role, as now; `/schools/<code>~<campus>` is a post, where `<campus>` is the campus's id (a campus has no short code, and its name can change). `~` cannot occur in a school's code. A page hands its own address to the requests it makes, so two tabs can work at two campuses, and a form opened at one is saved at that one. A campus where the person has no post gets the answer of a school they do not belong to.
- **An address written for somebody else** (in an e-mail, on a printed page) is the school's own, never the writer's post.
- **The switcher that lists a person's schools lists their posts too** ("Greenfield, South: Campus administrator"), and the front door offers the same choice to somebody with more than one.
- **Only the school's administrator gives, changes and ends posts.** A campus administrator can end a post at their own campus below their own level. Deactivating, suspending or terminating a person covers the whole school, so for somebody with a post at another campus it is the school administrator's.
- **A list of a campus's people includes those who hold a post there:** members, staff, the teachers a timetable offers, accounts to link, and the readers of a notice.

## Alternatives Considered

- **Several memberships for one person in one school (AlEemaan's model):** the thirteen keys lose the pair they point at, and every reader of "the membership" would have to say which one. AlEemaan was built on it; here it would rewrite most of the people and question-bank tables for the same result.
- **One view of all their campuses together:** every one of those lines would need a set of campuses, and a role for each row where the roles differ. Every form that now starts from "their campus" would have to ask. A combined page, such as a day's timetable over all posts, can be added later without this.
- **The campus chosen in a cookie:** two tabs share a cookie, so a form opened at North could be saved at South.
- **A second account for the second campus:** two sign-ins, two sets of two-step verification, and a log that names two people.

## Consequences

- The migration adds a table and two triggers and changes no existing row or column. The triggers hold what one row cannot say: a post belongs to somebody whose main role is a staff role, and is never at the campus of that main role. People with one campus see no difference, and every address in use stays valid.
- Somebody with two posts sees one campus at a time and switches from the list of their schools: in the sidebar, or under More on a phone. A link in an e-mail opens the main role; where that role may not open the page and another post might, the page says so and offers the switch.
- A campus's name can be read only inside its school (ADR 0001), so the switcher and the front door read the names school by school, for the schools where the person holds a post.
- About a dozen lists choose people by the campus of their membership or staff record. Each has to ask about posts as well; forgetting one hides a person from a campus, it does not show them anything.
- An approver's scopes stay with the person (ADR 0018). They count at a post only when that post holds the permission to approve.
- Built in four steps, each its own pull request: the table and the resolver; the switcher and the front door; giving and ending posts on the Users page; the lists of people.
- **Revisit if:** people with several posts ask for one combined view, or a campus administrator should be able to invite somebody who already works at another campus.

## Enforced by

To be built with the code: a test of `resolveTenant` for every kind of post, one over real HTTP that runs the campus tests of ADR 0016 through a post instead of a main role, and a source test that no page builds an address from the school's code alone.

## Binds

- `src/lib/tenant/resolve-tenant.ts`, `src/lib/tenant/page-tenant.ts`, `src/lib/tenant/validate-code.ts`
- `src/lib/members/service.ts`, `src/lib/people/staff.ts`, `src/lib/announcements/audience.ts`
- `src/components/shell/`, `src/app/(app)/dashboard/page.tsx`
- `prisma/schema/tenancy.prisma`
