import "../support/env";
import { test, expect } from "@playwright/test";
import { withEnv, type Vars } from "../support/with-env";
import { setupKind, type SetupKind } from "@/lib/setup/status";
import { SETUP_TOKEN_MIN_LENGTH, expectedSetupToken, setupTokenMatches } from "@/lib/setup/token";

// Which set-up a server offers, if any, and the comparison of the token that guards it (task 0096). The set-ups themselves are run over HTTP in tests/api/setup.spec.ts (a Solo install) and
// tests/api/platform-setup.spec.ts (an installation for several schools).

test("a token too short to guard anything is said once in the server's log, without the token", async () => {
  const lines: string[] = [];
  const warn = console.warn;
  console.warn = (...args: unknown[]) => void lines.push(args.join(" "));
  try {
    await withEnv({ DEPLOYMENT_MODE: "saas", SETUP_TOKEN: "hunter2hunter2" }, () => {
      for (let i = 0; i < 3; i++) expect(setupKind()).toBeNull();
    });
  } finally {
    console.warn = warn;
  }
  expect(lines).toHaveLength(1);
  expect(lines[0]).toContain("[SETUP_TOKEN_TOO_SHORT]");
  expect(lines[0]).not.toContain("hunter2");
});

const cases: [string, Vars, SetupKind | null][] = [
  ["Solo without a token", { DEPLOYMENT_MODE: "solo", SETUP_TOKEN: undefined }, "school"],
  ["Solo with a token, however short", { DEPLOYMENT_MODE: "solo", SETUP_TOKEN: "abc" }, "school"],
  ["several schools, no token", { DEPLOYMENT_MODE: "saas", SETUP_TOKEN: undefined }, null],
  ["several schools, an empty token", { DEPLOYMENT_MODE: "saas", SETUP_TOKEN: "" }, null],
  ["several schools, a token of spaces", { DEPLOYMENT_MODE: "saas", SETUP_TOKEN: " ".repeat(40) }, null],
  ["several schools, one character too few", { DEPLOYMENT_MODE: "saas", SETUP_TOKEN: "x".repeat(SETUP_TOKEN_MIN_LENGTH - 1) }, null],
  ["several schools, spaces do not make up the length", { DEPLOYMENT_MODE: "saas", SETUP_TOKEN: `  ${"x".repeat(15)}  ` }, null],
  ["several schools, long enough", { DEPLOYMENT_MODE: "saas", SETUP_TOKEN: "x".repeat(SETUP_TOKEN_MIN_LENGTH) }, "platform"],
  ["no mode set, which means several schools", { DEPLOYMENT_MODE: undefined, SETUP_TOKEN: "x".repeat(40) }, "platform"],
];
for (const [label, vars, kind] of cases) {
  test(`${label}: ${kind === null ? "no set-up" : `the set-up of a ${kind}`}`, async () => {
    await withEnv(vars, () => expect(setupKind()).toBe(kind));
  });
}

test("the token is compared whole: every other value, longer, shorter, empty or in another case, is refused", async () => {
  await withEnv({ SETUP_TOKEN: "  Correct-Token-0123  " }, () => {
    const expected = expectedSetupToken()!;
    expect(expected).toBe("Correct-Token-0123"); // spaces around it are not part of it, on either side
    for (const good of ["Correct-Token-0123", " Correct-Token-0123\n"]) expect(setupTokenMatches(expected, good), good).toBe(true);
    for (const bad of ["", " ", "correct-token-0123", "Correct-Token-012", "Correct-Token-01234", "Correct-Token-0124", "x".repeat(5000)])
      expect(setupTokenMatches(expected, bad), bad.slice(0, 30)).toBe(false);
  });
});
