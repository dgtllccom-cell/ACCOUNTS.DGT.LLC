/**
 * Who may see a Sales Booking's USD amount and exchange rate.
 *
 *  - Super Admin: always.
 *  - Country / Branch Admin (any login with financial field access): yes — but only for the orders the sales APIs already scope
 *    to their own country / branch (authorizeApiScope + the SQL scope filter); this rule never widens that scope.
 *  - Logins without financial access (operations, shipping-line, staff) and any Shipping-only login: no. Shipping-only logins are
 *    additionally refused the whole Sales module (assertResourceDomain("sales") + requirePageDomain("business")).
 *
 * Pure, so the rule is unit-tested; routes call `redactSalesFx` before returning a row.
 */
import type { ErpSession } from "@/lib/auth/session";
import { isShippingDomainOnly } from "@/lib/permissions/shipping-explicit-gate";

export const SALES_FX_COLUMNS = ["exchange_rate", "total_goods_usd"] as const;
const FX_FORM_KEYS = ["exchangeRate", "totalGoodsUsd", "exchange_rate", "total_goods_usd", "secondaryExchangeRate", "usdRate", "usdAmount"] as const;

export function canViewSalesFx(session: Pick<ErpSession, "isSuperAdmin" | "canViewFinancials" | "operationalDomains">): boolean {
  if (session.isSuperAdmin) return true;
  if (isShippingDomainOnly(session as ErpSession)) return false;
  return Boolean(session.canViewFinancials);
}

function scrubForm(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(scrubForm);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if ((FX_FORM_KEYS as readonly string[]).includes(k)) continue;
      out[k] = scrubForm(v);
    }
    return out;
  }
  return value;
}

/** Returns the row without USD / exchange-rate values (columns removed, nested form_data keys scrubbed). Allowed viewers get the row untouched. */
export function redactSalesFx<T extends Record<string, any>>(row: T, allowed: boolean): T {
  if (allowed || !row) return row;
  const out: Record<string, any> = { ...row };
  for (const c of SALES_FX_COLUMNS) delete out[c];
  if (out.form_data) {
    let fd = out.form_data;
    if (typeof fd === "string") { try { fd = JSON.parse(fd); } catch { fd = null; } }
    if (fd) out.form_data = scrubForm(fd);
  }
  return out as T;
}
export function redactSalesFxRows<T extends Record<string, any>>(rows: T[], allowed: boolean): T[] {
  return allowed ? rows : rows.map((r) => redactSalesFx(r, false));
}
