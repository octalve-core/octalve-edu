import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

// Two rules of the shell that no type checks (task 0083).

const files = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const at = path.join(dir, entry.name);
    return entry.isDirectory() ? files(at) : [at];
  });
const src = path.join(process.cwd(), "src");
const relative = (file: string) => path.relative(src, file).split(path.sep).join("/");

/// White text on the plain brand colour (any strength of it). Filled controls use `bg-brand-strong`, which has its own hover colour.
const whiteOnPlainBrand = (line: string) => /\btext-white\b/.test(line) && /(?<![\w-])bg-brand(?![\w-])/.test(line);

test("the detector finds white on the plain brand colour and leaves the strong fill alone", () => {
  expect(whiteOnPlainBrand('"bg-brand text-white shadow-sm"')).toBe(true);
  expect(whiteOnPlainBrand('"text-white hover:bg-brand/90"')).toBe(true);
  expect(whiteOnPlainBrand('"bg-brand-strong text-white hover:bg-brand-strong-hover"')).toBe(false);
  expect(whiteOnPlainBrand('"bg-brand-tint text-brand-fg hover:bg-brand/20"')).toBe(false);
});

test("only the three logo tiles put white on the plain brand colour", () => {
  const found = files(src)
    .filter((file) => /\.tsx?$/.test(file))
    .flatMap((file) =>
      fs
        .readFileSync(file, "utf8")
        .split("\n")
        .filter(whiteOnPlainBrand)
        .map(() => relative(file)),
    );
  expect(found.sort()).toEqual(["components/auth/AuthShell.tsx", "components/landing/LandingPage.tsx", "components/shell/BrandMark.tsx"]);
});

test("there is no loading file under src/app: with one, a page that answers 403, 404 or a redirect would answer 200 first", () => {
  const loading = files(path.join(src, "app")).filter((file) => /[\\/]loading\.(tsx|ts|jsx|js)$/.test(file));
  expect(loading.map(relative)).toEqual([]);
});
