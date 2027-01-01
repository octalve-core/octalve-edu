import { existsSync } from "node:fs";
import { join } from "node:path";
import { test, expect } from "@playwright/test";
import { Role } from "@prisma/client";
import manifest from "@/app/manifest";
import { shortcutHref } from "@/components/shell/nav";
import { needsSchool, QUICK_TOOL_IDS, quickToolFrom } from "@/components/tools/types";

// What the installed app declares, and where its shortcuts lead (task 0081).

test("the app has a stable id and three icons declared at their real size, one of them maskable", () => {
  const app = manifest();
  expect(app).toMatchObject({ id: "/", scope: "/", start_url: "/dashboard", display: "standalone" });
  expect(app.icons?.map((i) => `${i.sizes} ${i.purpose} ${i.src}`)).toEqual([
    "192x192 any /pwa-icons/icon-192.png",
    "512x512 any /icon",
    "512x512 maskable /pwa-icons/icon-512-maskable.png",
  ]);
  expect(app.icons?.every((i) => i.type === "image/png")).toBe(true);
});

test("every shortcut leads to a page that exists and asks for something the app answers", () => {
  const shortcuts = manifest().shortcuts ?? [];
  expect(shortcuts.length).toBe(5);
  for (const { url } of shortcuts) {
    const { pathname, searchParams } = new URL(url, "http://x");
    expect(existsSync(join(process.cwd(), "src/app/(app)", pathname, "page.tsx")), url).toBe(true);
    const tool = searchParams.get("tool");
    const action = searchParams.get("action");
    if (tool) expect(QUICK_TOOL_IDS as readonly string[], url).toContain(tool);
    else expect(action, url).toBe("attendance");
  }
});

const school = (role: Role) => ({ address: "riverside", code: "riverside", name: "R", campus: null, role, permissions: [] });

test("a person with one school is taken to what the shortcut asked for, inside that school", () => {
  for (const role of Object.values(Role)) {
    for (const tool of QUICK_TOOL_IDS) expect(shortcutHref(school(role), { tool })).toBe(`/schools/riverside?tool=${tool}`);
  }
  for (const role of [Role.ADMIN, Role.CAMPUS_ADMIN, Role.TEACHING_STAFF, Role.NON_TEACHING_STAFF])
    expect(shortcutHref(school(role), { action: "attendance" }), role).toBe("/schools/riverside/academics?section=attendance");
  for (const role of [Role.STUDENT, Role.PARENT])
    expect(shortcutHref(school(role), { action: "attendance" }), role).toBe("/schools/riverside");
});

test("at one of several campuses a shortcut leads into that one, by the role held there", () => {
  const at = (role: Role) => ({ ...school(role), address: "riverside~cmsouth1", campus: "South" });
  expect(shortcutHref(at(Role.CAMPUS_ADMIN), { tool: "broadcast" })).toBe("/schools/riverside~cmsouth1?tool=broadcast");
  expect(shortcutHref(at(Role.TEACHING_STAFF), { action: "attendance" })).toBe("/schools/riverside~cmsouth1/academics?section=attendance");
  expect(shortcutHref(at(Role.CAMPUS_ADMIN), { tool: "nope" })).toBe("/schools/riverside~cmsouth1");
});

test("anything else in the query leads to the school's overview and nowhere else", () => {
  for (const query of [
    {},
    { tool: "" },
    { tool: "nope" },
    { tool: "Calculator" },
    { tool: ["calculator", "broadcast"] },
    { tool: "constructor" },
    { tool: "calculator&x=1" },
    { tool: "//evil.example" },
    { action: "delete" },
    { action: ["attendance"] },
  ]) {
    expect(shortcutHref(school(Role.ADMIN), query), JSON.stringify(query)).toBe("/schools/riverside");
  }
});

test("only the five tools are known, and three of them work on a school's records", () => {
  expect(QUICK_TOOL_IDS.map((id) => [id, quickToolFrom(id), needsSchool(id)])).toEqual(
    QUICK_TOOL_IDS.map((id) => [id, id, ["payment-recorder", "payment-link", "broadcast"].includes(id)]),
  );
  for (const value of [null, undefined, "", "Calculator", ["calculator"]]) expect(quickToolFrom(value as never)).toBeNull();
});
