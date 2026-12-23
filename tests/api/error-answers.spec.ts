import "../support/env";
import { test, expect } from "@playwright/test";
import { SAAS_URL } from "../support/env";
import { Role, createTenant, removeCreatedTenants, seedInstance, type TestTenant } from "../support/db";
import { api } from "../support/http";
import { member, type Person } from "../support/qbank-world";

// What a refused request says is written for the person who made it. The text of a database or unexpected error stays in the server's log.

let school: TestTenant;
let admin: Person;

test.beforeAll(async () => {
  await seedInstance();
  school = await createTenant({ name: "Answers School" });
  admin = await member(school, Role.ADMIN, null, "Admin");
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

const call = (path: string, method: "POST" | "DELETE", body?: object) =>
  api(`/api/v1/schools/${school.code}${path}`, { baseUrl: SAAS_URL, cookie: admin.cookie, method, body });

test("a domain registered twice, and one that is not there, are answered in words", async () => {
  const domain = `portal-${school.code}.example.org`;
  expect((await call("/domains", "POST", { domain })).status).toBe(201);

  const again = await call("/domains", "POST", { domain });
  expect(again.status, again.text).toBe(409);
  expect(again.json.error.message).toBe("That domain is already registered.");

  const missing = await call("/domains/no-such-domain", "DELETE");
  expect(missing.status, missing.text).toBe(404);
  expect(missing.json.error.message).toBe("Not found.");
});

test("a template saved twice under one code and channel is answered in words", async () => {
  const template = { code: "OPEN_DAY", name: "Open day", channel: "SMS", bodyTemplate: "The open day is on Friday." };
  expect((await call("/communication/templates", "POST", template)).status).toBe(201);

  const again = await call("/communication/templates", "POST", template);
  expect(again.status, again.text).toBe(409);
  expect(again.json.error.message).toBe("This school already has a template with that code for that channel.");
});
