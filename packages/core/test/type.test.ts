import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { TYPE, TYPE_SIZES } from "../src/theme.ts";

// Both apps use the five text styles of core TYPE and nothing else (CLAUDE.md, UI contract: Type).
const repo = join(import.meta.dirname, "..", "..", "..");

function files(dir: string, ext: RegExp): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : files(path, ext);
    return ext.test(name) ? [path] : [];
  });
}

test("the scale: five styles, nothing under 12px, semi-bold only for title and heading", () => {
  assert.deepEqual(TYPE_SIZES, [12, 13, 15, 17, 20]);
  for (const [role, t] of Object.entries(TYPE)) {
    assert.ok(t.size >= 12, role);
    assert.ok(t.lineHeight >= t.size * 1.2, `${role} line height`);
    if (t.weight === 600) assert.ok(role === "title" || role === "heading", role);
  }
});

test("mobile sets no font size off the scale", () => {
  const mobile = join(repo, "apps", "mobile");
  const off: string[] = [];
  for (const path of ["app", "components", "src"].flatMap((d) => files(join(mobile, d), /\.tsx?$/))) {
    const src = readFileSync(path, "utf8");
    for (const m of src.matchAll(/fontSize:\s*(\d+)/g)) {
      if (!TYPE_SIZES.includes(Number(m[1]))) off.push(`${path.slice(mobile.length + 1)}: ${m[0]}`);
    }
  }
  assert.deepEqual(off, []);
});

test("desktop maps Tailwind's sizes onto the scale and uses no other size", () => {
  const desktop = join(repo, "apps", "desktop", "src");
  const css = readFileSync(join(desktop, "index.css"), "utf8");
  const size = (name: string) => Number(css.match(new RegExp(`--text-${name}: *([0-9]+)px`))?.[1]);
  const lineHeight = (name: string) => Number(css.match(new RegExp(`--text-${name}--line-height: *([0-9]+)px`))?.[1]);
  const roles = { xs: TYPE.label, sm: TYPE.caption, base: TYPE.body, lg: TYPE.heading, xl: TYPE.title, "2xl": TYPE.title };
  for (const [name, t] of Object.entries(roles)) {
    assert.equal(size(name), t.size, `--text-${name}`);
    assert.equal(lineHeight(name), t.lineHeight, `--text-${name}--line-height`);
  }
  const off: string[] = [];
  for (const path of files(desktop, /\.tsx$/)) {
    const src = readFileSync(path, "utf8");
    for (const m of src.matchAll(/\btext-(\[[^\]]+\]|3xl|4xl|5xl|6xl)/g)) {
      if (!m[1].startsWith("[var(") && !/^\[#|^\[(rgb|hsl)/.test(m[1])) off.push(`${path.slice(desktop.length + 1)}: ${m[0]}`);
    }
  }
  assert.deepEqual(off, []);
});
