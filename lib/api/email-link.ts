import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function linkEmailAccount(options: {
  countryId: string;
  countryBranchId?: string | null;
  cityBranchId?: string | null;
  scope: "country" | "country_branch" | "city_branch";
  displayName: string;
  emailAddress: string;
  adminEmail?: string | null;
  isActive?: boolean;
  settings?: any;
}) {
  const supabase = createSupabaseAdminClient() as any;
  const emailLower = options.emailAddress.trim().toLowerCase();

  // Resolve default email provider (from email domain or default)
  const domain = emailLower.split("@")[1] || "dgt.llc";
  const { data: provider } = await supabase
    .from("erp_email_providers")
    .select("id")
    .eq("domain", domain)
    .is("deleted_at", null)
    .maybeSingle();

  let providerId = provider?.id;
  if (!providerId) {
    const { data: defaultProvider } = await supabase
      .from("erp_email_providers")
      .select("id")
      .is("deleted_at", null)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    providerId = defaultProvider?.id || null;
  }

  // Check if email account already exists
  const { data: existing } = await supabase
    .from("erp_email_accounts")
    .select("id")
    .eq("email_address", emailLower)
    .is("deleted_at", null)
    .maybeSingle();

  // Merge settings: read existing first so a save without a password field
  // does not wipe a previously saved SMTP password.
  let existingSettings: Record<string, any> = {};
  if (existing?.id) {
    const { data: existingRow } = await supabase
      .from("erp_email_accounts")
      .select("settings, smtp_host, smtp_port, imap_host, imap_port, smtp_password_encrypted, imap_password_encrypted")
      .eq("id", existing.id)
      .maybeSingle();
    existingSettings = existingRow?.settings || {};
  }
  const mergedSettings = { ...existingSettings, ...(options.settings || {}) };
  // If new settings omit smtpPass, keep the previous value so the password is not lost.
  if (!options.settings?.smtpPass && existingSettings.smtpPass) {
    mergedSettings.smtpPass = existingSettings.smtpPass;
  }

  // Mirror flattened SMTP/IMAP columns from merged settings for fast resolution.
  const smtpColumnPayload: Record<string, any> = {};
  if (mergedSettings.smtpHost) smtpColumnPayload.smtp_host = mergedSettings.smtpHost;
  if (mergedSettings.smtpPort) smtpColumnPayload.smtp_port = Number(mergedSettings.smtpPort);
  if (mergedSettings.imapHost) smtpColumnPayload.imap_host = mergedSettings.imapHost;
  if (mergedSettings.imapPort) smtpColumnPayload.imap_port = Number(mergedSettings.imapPort);

  const payload: Record<string, any> = {
    country_id: options.countryId,
    country_branch_id: options.countryBranchId || null,
    city_branch_id: options.cityBranchId || null,
    provider_id: providerId,
    scope: options.scope,
    display_name: options.displayName.trim(),
    email_address: emailLower,
    admin_email: options.adminEmail ? options.adminEmail.trim().toLowerCase() : null,
    cc_super_admin: true,
    cc_country_admin: true,
    is_active: options.isActive !== false,
    settings: mergedSettings,
    ...smtpColumnPayload,
    updated_at: new Date().toISOString()
  };

  async function upsert(withColumns: boolean) {
    const finalPayload = withColumns ? payload : { ...payload };
    if (!withColumns) {
      delete finalPayload.smtp_host;
      delete finalPayload.smtp_port;
      delete finalPayload.imap_host;
      delete finalPayload.imap_port;
    }
    if (existing?.id) {
      const { error } = await supabase.from("erp_email_accounts").update(finalPayload).eq("id", existing.id);
      if (error) throw error;
    } else {
      const { error } = await supabase.from("erp_email_accounts").insert({ ...finalPayload, created_at: new Date().toISOString() });
      if (error) throw error;
    }
  }

  try {
    await upsert(true);
  } catch (err: any) {
    // smtp_host/port/imap_host/port columns may not exist on older schema — retry without them.
    if (/column|does not exist/i.test(err?.message || "")) {
      await upsert(false);
    } else {
      throw new Error(err?.message || String(err));
    }
  }
}
