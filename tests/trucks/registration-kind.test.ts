import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n/ui";

const read = (p: string) => readFileSync(p, "utf8");

describe("Truck registration kind (Permanent / Temporary)", () => {
  const wizard = read("features/clearing-agent/components/truck-recreation-wizard.tsx");
  it("form creates and edits it, defaulting to permanent, and the list shows it", () => {
    expect(wizard).toContain('registrationKind: "permanent"');
    expect(wizard).toContain('registrationKind: row.registration_kind === "temporary" ? "temporary" : "permanent"');
    expect(wizard).toContain("registration_kind: form.registrationKind");
    expect(wizard).toContain('data-testid="trk-registration-kind"');
    expect(wizard).toContain('data-testid="trk-row-kind"');
  });
  it("APIs accept only permanent|temporary and tolerate a missing column", () => {
    const post = read("app/api/erp/master-data/trucks/route.ts");
    const patch = read("app/api/erp/master-data/trucks/[id]/route.ts");
    expect(post).toContain('body.registration_kind === "temporary"');
    expect(post).toContain("42703");
    expect(patch).toContain('["permanent", "temporary"].includes(body.registration_kind)');
    expect(patch).toContain("42703");
    expect(post).toContain("to_jsonb(t)->>'registration_kind'");
    expect(read("app/dashboard/clearing-agent/truck-registration/page.tsx")).toContain("to_jsonb(t)->>'registration_kind'");
  });
  it("labels exist in all five languages", () => {
    for (const lang of ["en", "ur", "ar", "fa", "ps"] as const) {
      for (const k of ["trk.registration_kind", "trk.kind_permanent", "trk.kind_temporary"] as const) expect(t(lang, k, "")).not.toBe("");
    }
    expect(t("ur", "trk.kind_temporary", "")).not.toBe(t("en", "trk.kind_temporary", ""));
  });
});
