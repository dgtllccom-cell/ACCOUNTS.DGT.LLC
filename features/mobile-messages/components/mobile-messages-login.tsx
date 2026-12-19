"use client";

import { useState, type FormEvent } from "react";
import { t } from "@/lib/i18n/ui";

const tt = (lang: string, key: string, fallback: string) => t(lang, key as never, fallback);

/** Phone sign-in for the Messages app. Uses the same login API as the ERP, so the same user ID and password work. */
export function MobileMessagesLogin({ lang }: { lang: string }) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rtl = ["ar", "ur", "fa", "ps"].includes(lang);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!identifier.trim() || !password.trim()) {
      setError(tt(lang, "mm.error_fill", "Enter your user ID and password."));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/erp/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ identifier: identifier.trim(), password: password.trim(), remember: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : data.error?.message ?? String(res.status));
        return;
      }
      window.location.href = "/m/messages";
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main dir={rtl ? "rtl" : "ltr"} className="flex min-h-[100dvh] items-center justify-center p-5">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-xl font-bold">{tt(lang, "mm.signin_title", "Sign in to Messages")}</h1>
        <input
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          placeholder={tt(lang, "mm.user", "User ID or email")}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="username"
          className="h-12 w-full rounded-xl border border-slate-300 bg-transparent px-4 text-base dark:border-slate-700"
        />
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={tt(lang, "mm.password", "Password")}
          autoComplete="current-password"
          className="h-12 w-full rounded-xl border border-slate-300 bg-transparent px-4 text-base dark:border-slate-700"
        />
        {error ? <p className="text-sm font-medium text-red-600">{error}</p> : null}
        <button type="submit" disabled={busy} className="h-12 w-full rounded-xl bg-slate-900 text-base font-semibold text-white disabled:opacity-60 dark:bg-white dark:text-slate-900">
          {busy ? tt(lang, "mm.signing", "Signing in…") : tt(lang, "mm.signin", "Sign in")}
        </button>
      </form>
    </main>
  );
}
