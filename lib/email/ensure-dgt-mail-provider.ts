/** The canonical provider is created by an explicit mailbox or organization
 * registration. Never overwrite an existing provider or store credentials here. */
export const DGT_TITAN_PROVIDER = {
  provider_name: "Titan Email (Hostinger)",
  provider_type: "managed",
  domain: "dgt.llc",
  smtp_host: "smtp.titan.email",
  smtp_port: 465,
  imap_host: "imap.titan.email",
  imap_port: 993,
  security_mode: "ssl",
  is_active: true,
  settings: {},
} as const;

export async function ensureDgtMailProvider(admin: any): Promise<string> {
  const find = async () => {
    const { data, error } = await admin.from("erp_email_providers")
      .select("id").ilike("domain", DGT_TITAN_PROVIDER.domain).is("deleted_at", null).eq("is_active", true).limit(1).maybeSingle();
    if (error) throw new Error("Unable to read email provider");
    return typeof data?.id === "string" ? data.id : null;
  };
  const existing = await find();
  if (existing) return existing;

  const { data, error } = await admin.from("erp_email_providers")
    .insert(DGT_TITAN_PROVIDER).select("id").single();
  if (!error && typeof data?.id === "string") return data.id;
  // A concurrent registration may have created the same unique domain.
  if (error?.code === "23505") {
    const concurrent = await find();
    if (concurrent) return concurrent;
  }
  throw new Error("Unable to register the DGT email provider");
}
