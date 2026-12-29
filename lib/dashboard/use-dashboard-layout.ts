"use client";

import { useCallback, useEffect, useState } from "react";
import { defaultLayout, mergeLayout, type DashboardLayoutConfig, type DashboardRole } from "./layout";

/**
 * Client hook for a role's saved dashboard layout (contract: lib/dashboard/layout.ts).
 * Pass `initial` when the server page already read it (no flash); otherwise it is fetched.
 * `save(config)` is Super Admin only (the API refuses everyone else).
 */
export function useDashboardLayout(role: DashboardRole, initial?: DashboardLayoutConfig | null) {
  const [config, setConfig] = useState<DashboardLayoutConfig>(() => initial ?? defaultLayout(role));
  const [loading, setLoading] = useState(!initial);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/erp/admin/dashboard-settings/layout?role=${role}`, { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) throw new Error(json?.error?.message || json?.message || `HTTP ${res.status}`);
      setConfig(mergeLayout(role, json.data?.config));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [role]);

  useEffect(() => {
    if (initial) {
      setConfig(initial);
      setLoading(false);
      return;
    }
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload when the role changes only
  }, [role]);

  const save = useCallback(
    async (next: Pick<DashboardLayoutConfig, "order" | "hidden" | "sizes" | "theme">) => {
      const res = await fetch("/api/erp/admin/dashboard-settings/layout", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role, order: next.order, hidden: next.hidden, sizes: next.sizes, theme: next.theme })
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) throw new Error(json?.error?.message || json?.message || `HTTP ${res.status}`);
      const saved = mergeLayout(role, json.data?.config);
      setConfig(saved);
      return saved;
    },
    [role]
  );

  return { config, setConfig, loading, error, reload, save };
}
