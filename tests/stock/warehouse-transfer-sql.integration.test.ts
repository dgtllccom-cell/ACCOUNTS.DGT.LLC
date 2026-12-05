import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

it("conserves 2,500 cartons through the real warehouse SQL workflow", () => {
  // The script constructs a new in-memory database and cannot see a remote DATABASE_URL.
  const out = execFileSync(process.execPath, ["scripts/dev/warehouse-goods-transfer-pglite.mjs"], {
    cwd: process.cwd(),
    encoding: "utf8",
    env: { PATH: process.env.PATH, NODE_ENV: "test", TZ: "UTC" },
    timeout: 45_000,
  });
  expect(out).toMatch(/PASS: isolated PostgreSQL engine.*2,500 Cartons conserved/);
}, 50_000);
