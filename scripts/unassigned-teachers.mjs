#!/usr/bin/env node
// Operator check (task 0010 F3, ISS-0013): which active teachers would see NO class arm under the attendance rule?
//
//   pnpm teachers:unassigned [-- <school-code>]
//
// Since task 0010 F3 a teacher reads and writes attendance only for the arms they are ASSIGNED to - a subject assignment or a timetable slot of their
// staff record - within their own campus. Somebody who teaches at several campuses (ADR 0019) is judged at each by itself: classes at South do not count at North. Before that, any teacher could mark any arm, so a school that never recorded assignments would find all its
// teachers locked out the day this ships. Run this against a school BEFORE deploying: every teacher it lists needs an administrator to assign them (People -> Staff
// -> assignments) or to add them to the timetable. READ-ONLY: it changes nothing. Without a code it reports every school.
//
// Connects with DIRECT_URL (the migrator), like the other operator scripts, and sets each school's context for its own reads (the tables are under
// row-level security). Self-contained (plain Node + Prisma, no app imports).
import { PrismaClient } from "@prisma/client";

try {
  process.loadEnvFile(".env");
} catch {
  // no .env - the URLs may come from the environment
}

const args = process.argv.slice(2).filter((arg) => arg !== "--");
if (args.length > 1 || args.some((arg) => arg.startsWith("-"))) {
  console.error("Usage: pnpm teachers:unassigned [-- <school-code>]");
  process.exit(2);
}
const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error("Set DIRECT_URL (the migrator) in .env or the environment.");
  process.exit(2);
}

const prisma = new PrismaClient({ datasourceUrl: url });
try {
  const schools = await prisma.tenant.findMany({
    where: args[0] ? { code: args[0].trim().toLowerCase() } : {},
    select: { id: true, code: true, name: true },
    orderBy: { code: "asc" },
  });
  if (schools.length === 0) {
    console.error(args[0] ? `No school with the code ${args[0]}.` : "There are no schools.");
    process.exit(1);
  }
  for (const school of schools) {
    const { teachers, idle } = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${school.id}, true)`;
      const members = await tx.tenantMembership.findMany({
        where: {
          tenantId: school.id,
          deactivatedAt: null,
          OR: [{ role: "TEACHING_STAFF" }, { posts: { some: { role: "TEACHING_STAFF" } } }],
        },
        select: {
          userId: true,
          role: true,
          campusId: true,
          campus: { select: { name: true } },
          posts: { where: { role: "TEACHING_STAFF" }, select: { campusId: true, campus: { select: { name: true } } } },
          user: { select: { name: true, email: true } },
        },
      });
      const classes = { select: { classArm: { select: { classGroup: { select: { campusId: true } } } } } };
      const records = await tx.staffRecord.findMany({
        where: { tenantId: school.id, archivedAt: null, userId: { in: members.map((m) => m.userId) } },
        select: { userId: true, assignments: classes, timetableSlots: classes },
      });
      /// The campuses (null: the whole school) of the classes each person is given.
      const taught = new Map(
        records.map((r) => [r.userId, [...r.assignments, ...r.timetableSlots].map((row) => row.classArm.classGroup.campusId)]),
      );
      // Where they teach: the main role, if it is a teacher's, and every further campus where they are a teacher. A main role of no campus counts any class.
      const places = members.flatMap((m) => [
        ...(m.role === "TEACHING_STAFF" ? [{ ...m, at: m.campusId, campusName: m.campus?.name ?? null }] : []),
        ...m.posts.map((post) => ({ ...m, at: post.campusId, campusName: post.campus.name })),
      ]);
      const further = new Map(members.map((m) => [m.userId, m.posts.length > 0]));
      const idle = places.filter(
        (place) => !(taught.get(place.userId) ?? []).some((campus) => place.at === null || campus === null || campus === place.at),
      );
      return {
        teachers: places.length,
        idle: idle.map((place) => ({ ...place, label: further.get(place.userId) && place.campusName ? ` at ${place.campusName}` : "" })),
      };
    });
    if (teachers === 0) {
      console.log(`${school.code} (${school.name}): no active teaching staff.`);
    } else if (idle.length === 0) {
      console.log(`${school.code} (${school.name}): every active teaching staff member has at least one class arm.`);
    } else {
      console.log(`${school.code} (${school.name}): ${idle.length} of ${teachers} active teaching staff would see no class arm:`);
      for (const m of idle) console.log(`  - ${m.user.name ?? "(no name)"} <${m.user.email ?? "no email"}>${m.label}`);
    }
  }
} finally {
  await prisma.$disconnect();
}
