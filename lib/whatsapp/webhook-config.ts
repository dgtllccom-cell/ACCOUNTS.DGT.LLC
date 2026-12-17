/**
 * The two values Meta's incoming messages need. The server's environment wins; otherwise they are the ones the
 * Super Admin saved on the Meta page, kept on the company-wide account rows only.
 */
export type WebhookSecrets = { verifyToken: string; appSecret: string };

export async function loadWebhookSecrets(supabase: any): Promise<WebhookSecrets> {
  const env = { verifyToken: process.env.META_WHATSAPP_VERIFY_TOKEN ?? "", appSecret: process.env.META_WHATSAPP_APP_SECRET ?? "" };
  if (env.verifyToken && env.appSecret) return env;
  // Removed rows count too, so re-connecting the Super Admin's number does not lose the saved values.
  const { data } = await supabase
    .from("whatsapp_accounts")
    .select("verify_token, settings")
    .eq("scope", "super_admin")
    .order("updated_at", { ascending: false });
  const row = (data ?? []).find((r: any) => r.settings?.appSecret && r.verify_token);
  return row ? { verifyToken: row.verify_token, appSecret: row.settings.appSecret } : env;
}

const GRAPH = "https://graph.facebook.com/v19.0";
const call = (path: string, init: RequestInit) =>
  fetch(`${GRAPH}${path}`, { ...init, signal: AbortSignal.timeout(30_000) })
    .then((res) => res.json())
    .catch(() => null);

/** The app the access token belongs to. */
export async function fetchMetaAppId(accessToken: string): Promise<string | null> {
  const body = await call("/app", { headers: { Authorization: `Bearer ${accessToken}` } });
  return /^\d{5,30}$/.test(body?.id ?? "") ? body.id : null;
}

/**
 * Tells Meta where to deliver incoming messages. Meta calls the webhook back while answering, so the values
 * must already be saved. Secrets travel in the request body and headers, never in the address.
 */
export async function subscribeWebhook(options: { appId: string; wabaId: string; accessToken: string; callbackUrl: string } & WebhookSecrets): Promise<boolean> {
  const app = await call(`/${options.appId}/subscriptions`, {
    method: "POST",
    body: new URLSearchParams({
      object: "whatsapp_business_account",
      callback_url: options.callbackUrl,
      verify_token: options.verifyToken,
      fields: "messages",
      access_token: `${options.appId}|${options.appSecret}`,
    }),
  });
  if (app?.success !== true) return false;
  const waba = await call(`/${options.wabaId}/subscribed_apps`, { method: "POST", headers: { Authorization: `Bearer ${options.accessToken}` } });
  return waba?.success === true;
}
