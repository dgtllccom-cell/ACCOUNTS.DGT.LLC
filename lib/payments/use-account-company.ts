"use client";

import { useEffect, useState } from "react";

/** The company behind an account of the bill, as saved in the Account and Company masters. Read only; null = nothing saved or not allowed. */
export type AccountCompany = {
  name?: string | null; country?: string | null; registrationNo?: string | null; taxNo?: string | null;
  contactPerson?: string | null; phone?: string | null; email?: string | null; address?: string | null;
};

const cache = new Map<string, AccountCompany>();

export function useAccountCompany(side: "purchase" | "sales", code: string, lang: string): AccountCompany | null {
  const key = `${side}:${lang}:${code}`;
  const [found, setFound] = useState<{ key: string; company: AccountCompany } | null>(null);
  useEffect(() => {
    if (!code || code === "—" || cache.has(key)) return;
    let live = true;
    const path = side === "sales" ? "/api/erp/sales/account-profile" : "/api/erp/purchases/local-purchase/account-profile";
    Promise.resolve(fetch(`${path}?code=${encodeURIComponent(code)}&lang=${encodeURIComponent(lang)}`, { credentials: "include" }))
      .then((res) => res?.json?.())
      .then((body) => {
        const account = body?.data?.account, saved = body?.data?.company;
        if (!account && !saved) return;
        const company: AccountCompany = {
          name: saved?.name, country: saved?.country ?? account?.country, registrationNo: saved?.registrationNo, taxNo: saved?.taxNo,
          contactPerson: saved?.contactPerson, phone: saved?.phone ?? account?.phone, email: saved?.email ?? account?.email, address: saved?.address ?? account?.address,
        };
        cache.set(key, company);
        if (live) setFound({ key, company });
      }).catch(() => { /* the card keeps its dashes */ });
    return () => { live = false; };
  }, [side, code, lang, key]);
  return cache.get(key) ?? (found?.key === key ? found.company : null);
}
