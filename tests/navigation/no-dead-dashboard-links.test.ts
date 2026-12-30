import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Every fixed "/dashboard/…" link in the code must open a page that exists, so nobody lands on "404 - Page Not Found". */
const walk = (dir: string, out: string[] = []): string[] => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name.startsWith(".")) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p.replace(/\\/g, "/"));
  }
  return out;
};

const routes = walk("app")
  .filter((p) => p.endsWith("/page.tsx"))
  .map((p) => p.slice(3, -"/page.tsx".length).replace(/\/\([^)]*\)/g, ""))
  .map((r) => new RegExp("^" + r.split("/").map((seg) => (/^\[\[?\.\.\./.test(seg) ? ".*" : /^\[/.test(seg) ? "[^/]+" : seg.replace(/[.*+?^${}()|\\]/g, "\\$&"))).join("/") + "$"));

const configured = readFileSync(["next.config.ts", "next.config.mjs", "next.config.js"].find((f) => { try { readFileSync(f); return true; } catch { return false; } })!, "utf8");
const redirects = new Set([...configured.matchAll(/source:\s*["']([^"']+)/g)].map((m) => m[1]));

/** Descriptions, prefixes and examples — text that is never opened as a link. */
const NOT_LINKS = new Set(["lib/health/scanner.ts", "lib/reports/audit-report-data.ts", "components/ui/smart-summary.tsx", "features/dgt-connect/share-bridge.ts"]);

describe("dashboard links", () => {
  it("open pages that exist", () => {
    const dead: string[] = [];
    for (const file of ["app", "components", "features", "lib"].flatMap((d) => walk(d)).filter((p) => /\.tsx?$/.test(p) && !NOT_LINKS.has(p))) {
      const src = readFileSync(file, "utf8");
      for (const m of src.matchAll(/["'`](\/dashboard(?:\/[A-Za-z0-9_-]+)*)(["'`?#])/g)) {
        if (!routes.some((r) => r.test(m[1])) && !redirects.has(m[1])) dead.push(`${m[1]} (${file})`);
      }
    }
    expect(dead).toEqual([]);
  });
});
