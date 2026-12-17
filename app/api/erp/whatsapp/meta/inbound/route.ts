import { randomBytes } from "crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { loadMetaConnection } from "@/lib/whatsapp/meta-connection";
import { fetchMetaAppId, subscribeWebhook } from "@/lib/whatsapp/webhook-config";

// Turns on incoming messages. The app secret is written here and never sent back.
export const dynamic = "force-dynamic";

const schema = z.object({
  appSecret: z.string().trim().regex(/^[0-9a-f]{32}$/i),
  origin: z.string().url().startsWith("https://"),
});

export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    if (!session.isSuperAdmin) return apiError("FORBIDDEN", "Only the Super Admin can manage the Meta connection", 403);
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return apiError("BAD_SECRET", "That is not a Meta app secret", 422);

    const supabase = createSupabaseAdminClient() as any;
    const connection = await loadMetaConnection(supabase);
    const { data: company, error: readError } = await supabase
      .from("whatsapp_accounts")
      .select("id, verify_token, settings")
      .eq("scope", "super_admin")
      .is("deleted_at", null)
      .limit(1)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    const appId = connection ? await fetchMetaAppId(connection.access_token) : null;
    if (!connection || !company || !appId) return apiError("META_REJECTED", "Connect the Super Admin's number first", 422);

    const verifyToken = company.verify_token || randomBytes(24).toString("hex");
    const save = (settings: Record<string, unknown>) =>
      supabase.from("whatsapp_accounts").update({ verify_token: verifyToken, settings, updated_at: new Date().toISOString() }).eq("id", company.id);

    const { error } = await save({ ...company.settings, appSecret: parsed.data.appSecret });
    if (error) throw new Error(error.message);

    const ok = await subscribeWebhook({
      appId,
      wabaId: connection.waba_id,
      accessToken: connection.access_token,
      callbackUrl: `${new URL(parsed.data.origin).origin}/api/whatsapp/webhook`,
      verifyToken,
      appSecret: parsed.data.appSecret,
    });
    if (!ok) {
      await save(company.settings ?? {});
      return apiError("BAD_SECRET", "Meta did not accept the app secret", 422);
    }
    await supabase.from("whatsapp_accounts").update({ webhook_registered: true }).eq("waba_id", connection.waba_id).is("deleted_at", null);
    return apiOk({ ready: true });
  } catch (error) {
    return handleApiError(error);
  }
}
