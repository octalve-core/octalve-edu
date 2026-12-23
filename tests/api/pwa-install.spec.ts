import "../support/env";
import fs from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";
import { SAAS_URL } from "../support/env";
import { Role, addMembership, createTenant, createUser, removeCreatedTenants, seedInstance, type TestTenant } from "../support/db";
import { api, cookieHeader, loginAs } from "../support/http";

// What a browser asks for to install the app (task 0081): the manifest and its pictures, what the service worker keeps for offline use, and where
// a home-screen shortcut lands. All but the last is asked for before anyone has signed in.

const SAAS = { baseUrl: SAAS_URL };
let a: TestTenant;
const cookie: Record<string, string> = {};

/// The width and height a PNG states in its header.
const sizeOf = (bytes: Buffer) => `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`;

test.beforeAll(async () => {
  await seedInstance();
  a = await createTenant({ name: "Installable School" });
  for (const [who, role] of [
    ["admin", Role.ADMIN],
    ["student", Role.STUDENT],
  ] as const) {
    const user = await createUser({ name: who });
    await addMembership(user.id, a.id, role);
    const res = await loginAs(user, SAAS);
    expect(res.status).toBe(200);
    cookie[who] = cookieHeader(res.token!);
  }
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

test("every picture the manifest names is a PNG of the size it states", async () => {
  const res = await api("/manifest.webmanifest", SAAS);
  expect(res.status).toBe(200);
  const icons = res.json.icons as { src: string; sizes: string; type: string }[];
  expect(icons.map((icon) => icon.sizes)).toEqual(["192x192", "512x512", "512x512"]);
  for (const icon of [...icons, { src: "/apple-icon", sizes: "180x180", type: "image/png" }]) {
    const picture = await api(icon.src, SAAS);
    expect(picture.status, icon.src).toBe(200);
    expect(picture.headers.get("content-type"), icon.src).toBe(icon.type);
    expect(sizeOf(picture.bytes), icon.src).toBe(icon.sizes);
  }
  for (const other of ["/pwa-icons/other.png", "/pwa-icons/icon-512.png", "/pwa-icons/constructor"]) {
    expect((await api(other, SAAS)).status, other).toBe(404);
  }
});

test("every address the service worker keeps for offline use is served: one that is not would leave it with none", async () => {
  const source = fs.readFileSync(path.join(process.cwd(), "public", "sw.js"), "utf8");
  const list = /const PRECACHE_RESOURCES = (\[[^\]]*\]);/.exec(source);
  expect(list).not.toBeNull();
  const addresses = JSON.parse(list![1]) as string[];
  expect(addresses).toContain("/offline");
  for (const address of addresses) expect((await api(address, SAAS)).status, address).toBe(200);
});

test("a shortcut lands on the person's school with what was asked for", async () => {
  const landing = async (who: string, query: string) => {
    const res = await api(`/dashboard?${query}`, { ...SAAS, cookie: cookie[who] });
    expect(res.status, `${who} ${query}`).toBe(307);
    return new URL(res.headers.get("location")!, SAAS_URL).href.slice(SAAS_URL.length);
  };
  expect(await landing("admin", "tool=payment-recorder")).toBe(`/schools/${a.code}?tool=payment-recorder`);
  expect(await landing("admin", "action=attendance")).toBe(`/schools/${a.code}/academics?section=attendance`);
  expect(await landing("student", "action=attendance")).toBe(`/schools/${a.code}`);
  expect(await landing("admin", "tool=nope")).toBe(`/schools/${a.code}`);
});
