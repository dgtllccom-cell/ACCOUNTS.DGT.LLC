"use client";
import { DemoTopBar } from "@/components/design/demo-kit";

import { useCallback, useEffect, useState } from "react";
import { Copy, ExternalLink, Loader2, Trash2 } from "lucide-react";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { RemoveChannelDialog, RemovedChannels } from "@/components/ui/channel-guard";

type Account = { id: string; scope: string; display_name: string; phone_number: string; phone_number_id: string; country_id: string | null; city_branch_id: string | null };
type Branch = { id: string; name: string; country_id: string; countryName: string };
type Data = { wabaId: string | null; tokenWorks: boolean; numbers: { id: string; phone: string; verifiedName: string }[]; accounts: Account[]; branches: Branch[]; repliesOn: boolean };

const input = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring";
const card = "space-y-3 rounded-xl border border-border bg-card p-4";
const primary = "inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50";

export function MetaCenter() {
  const lang = useActiveLanguage();
  const tt = (key: string, fallback: string) => t(lang, key as never, fallback);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wabaId, setWabaId] = useState("");
  const [token, setToken] = useState("");
  const [origin, setOrigin] = useState("");
  const [secret, setSecret] = useState("");
  const [removing, setRemoving] = useState<Account | null>(null);
  const [removed, setRemoved] = useState<{ id: string; display_name: string; phone_number: string }[]>([]);

  const explain = (code: string | undefined) =>
    code === "META_REJECTED" ? tt("meta.rejected", "Meta did not accept the business account ID and token.")
    : code === "BAD_SECRET" ? tt("meta.bad_secret", "Meta did not accept the app secret.")
    : code === "CHOOSE_PLACE" ? tt("meta.choose_place", "Choose the country or branch.")
    : tt("meta.failed", "That did not work. Please try again.");

  const load = useCallback(async () => {
    const res = await fetch(`/api/erp/whatsapp/meta?lang=${lang}`).then((r) => r.json()).catch(() => null);
    if (res?.ok) setData(res.data);
    else setError(res?.error?.code ?? "FAILED");
    const gone = await fetch("/api/erp/whatsapp/accounts?removed=1").then((r) => r.json()).catch(() => null);
    setRemoved(gone?.ok ? gone.data : []);
  }, [lang]);

  useEffect(() => {
    setOrigin(window.location.origin);
    load();
  }, [load]);

  async function send(method: string, url: string, body?: unknown) {
    setBusy(true);
    setError(null);
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined })
      .then((r) => r.json())
      .catch(() => null);
    if (!res?.ok) setError(res?.error?.code ?? "FAILED");
    await load();
    setBusy(false);
    return !!res?.ok;
  }

  const copyRow = (label: string, value: string) => (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2">
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="break-words text-sm font-medium" dir="ltr">{value}</p>
      </div>
      <button type="button" onClick={() => navigator.clipboard.writeText(value)} className="shrink-0 rounded-md p-2 hover:bg-accent" title={tt("meta.copy", "Copy")}>
        <Copy className="h-4 w-4" />
      </button>
    </div>
  );

  if (!data) {
    return <div className="flex justify-center py-16">{error ? <p className="text-sm text-destructive">{explain(error)}</p> : <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />}</div>;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <DemoTopBar
        testId="meta-top"
        title={<>Meta · WhatsApp</>}
        below={<p className="m-0 text-xs font-medium text-indigo-100">{tt("meta.intro", "Save the Meta token here once. Then give each number to the Super Admin, a country or a branch.")}</p>}
      />
      {removing && (
        <RemoveChannelDialog value={removing.phone_number} onCancel={() => setRemoving(null)} onRemove={async (typed) => { await send("DELETE", `/api/erp/whatsapp/accounts/${removing.id}?confirm=${encodeURIComponent(typed)}`); setRemoving(null); }} />
      )}
      <RemovedChannels rows={removed.map((r) => ({ id: r.id, value: r.phone_number, name: r.display_name }))} onBringBack={async (id) => { await send("POST", `/api/erp/whatsapp/accounts/${id}`); }} />
      {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{explain(error)}</p>}

      <form
        className={card}
        onSubmit={async (e) => {
          e.preventDefault();
          if (await send("PUT", "/api/erp/whatsapp/meta", { accessToken: token, wabaId: wabaId || undefined })) setToken("");
        }}
      >
        <p className="text-sm font-semibold">
          {tt("meta.connection", "Connection")}{" · "}
          <span className={data.tokenWorks ? "text-emerald-600" : "text-destructive"}>
            {data.tokenWorks ? tt("meta.working", "Working") : data.wabaId ? tt("meta.token_expired", "Token no longer works") : tt("meta.not_connected", "Not connected")}
          </span>
        </p>
        {!data.wabaId && (
          <input className={input} dir="ltr" required value={wabaId} onChange={(e) => setWabaId(e.target.value)} placeholder={tt("wa.f_waba_id", "WhatsApp Business Account ID")} />
        )}
        <input className={input} dir="ltr" type="password" autoComplete="off" required minLength={20} value={token} onChange={(e) => setToken(e.target.value)} placeholder={tt("meta.paste_token", "Paste the Meta token")} />
        <button type="submit" disabled={busy} className={primary}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {tt("meta.save_token", "Save token")}
        </button>
      </form>

      {data.wabaId && (
        <form
          className={card}
          onSubmit={async (e) => {
            e.preventDefault();
            if (await send("POST", "/api/erp/whatsapp/meta/inbound", { appSecret: secret, origin })) setSecret("");
          }}
        >
          <p className="text-sm font-semibold">
            {tt("meta.replies", "Incoming replies")}{" · "}
            <span className={data.repliesOn ? "text-emerald-600" : "text-destructive"}>
              {data.repliesOn ? tt("meta.replies_on", "On") : tt("meta.replies_off", "Off")}
            </span>
          </p>
          <input className={input} dir="ltr" type="password" autoComplete="off" required value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={tt("meta.paste_secret", "Paste the Meta app secret")} />
          <button type="submit" disabled={busy} className={primary}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {tt("meta.replies_start", "Turn on replies")}
          </button>
        </form>
      )}

      {data.numbers.length > 0 && (
        <section className={card}>
          <p className="text-sm font-semibold">{tt("meta.numbers", "Numbers in Meta")}</p>
          {data.numbers.map((n) => {
            const account = data.accounts.find((a) => a.phone_number_id === n.id);
            return (
              <div key={n.id} className="space-y-2 rounded-lg border border-border p-3">
                {copyRow(n.verifiedName || n.phone, n.phone)}
                {copyRow("Phone Number ID", n.id)}
                {account ? (
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span>
                      {account.display_name} · {account.scope === "super_admin"
                        ? tt("wa.scope_global", "Global (Super Admin)")
                        : data.branches.find((b) => b.id === account.city_branch_id)?.name ?? data.branches.find((b) => b.country_id === account.country_id)?.countryName}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setRemoving(account)}
                      className="rounded-md p-2 text-destructive hover:bg-destructive/10"
                      title={tt("meta.remove", "Remove")}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <Assign numberId={n.id} branches={data.branches} busy={busy} tt={tt} onAssign={(body) => send("POST", "/api/erp/whatsapp/meta", body)} />
                )}
              </div>
            );
          })}
        </section>
      )}

      <section className={card}>
        <p className="text-sm font-semibold">{tt("meta.for_meta", "To copy into Meta")}</p>
        {data.wabaId && copyRow(tt("wa.f_waba_id", "WhatsApp Business Account ID"), data.wabaId)}
        {origin && copyRow("Webhook URL", `${origin}/api/whatsapp/webhook`)}
        <a className="inline-flex items-center gap-1.5 text-sm text-primary underline" href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer">
          <ExternalLink className="h-4 w-4" />
          {tt("meta.open_meta", "Open Meta")}
        </a>
      </section>
    </div>
  );
}

function Assign({ numberId, branches, busy, tt, onAssign }: { numberId: string; branches: Branch[]; busy: boolean; tt: (k: string, f: string) => string; onAssign: (body: Record<string, unknown>) => void }) {
  const [scope, setScope] = useState("city_branch");
  const [place, setPlace] = useState("");
  const [name, setName] = useState("");
  const countries = [...new Map(branches.map((b) => [b.country_id, b.countryName])).entries()];
  return (
    <form
      className="grid gap-2 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        onAssign({ phoneNumberId: numberId, scope, displayName: name, countryId: scope === "country" ? place : undefined, cityBranchId: scope === "city_branch" ? place : undefined });
      }}
    >
      <select className={input} value={scope} onChange={(e) => { setScope(e.target.value); setPlace(""); }}>
        <option value="city_branch">{tt("wa.scope_city_branch", "City Branch")}</option>
        <option value="country">{tt("meta.country", "Country")}</option>
        <option value="super_admin">{tt("wa.scope_global", "Global (Super Admin)")}</option>
      </select>
      {scope !== "super_admin" && (
        <select className={input} required value={place} onChange={(e) => setPlace(e.target.value)}>
          <option value="">—</option>
          {scope === "country"
            ? countries.map(([id, label]) => <option key={id} value={id}>{label}</option>)
            : branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      )}
      <input className={input} required minLength={2} value={name} onChange={(e) => setName(e.target.value)} placeholder={tt("wa.f_display_name", "Display Name")} />
      <button type="submit" disabled={busy} className={primary}>{tt("meta.assign", "Give this number")}</button>
    </form>
  );
}
