import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { ensureDgtMailProvider } from "@/lib/email/ensure-dgt-mail-provider";

export type OrganizationMailboxLinkOptions = {
  countryId: string;
  countryBranchId?: string | null;
  cityBranchId?: string | null;
  scope: "country" | "country_branch" | "city_branch";
  displayName: string;
  emailAddress: string | null | undefined;
  adminEmail?: string | null;
  isActive?: boolean;
  settings?: Record<string, unknown>;
};

export type OrganizationMailboxLinkResult =
  | { status: "registered" | "already_linked"; accountId: string }
  | { status: "not_requested" | "invalid" | "conflict" | "provider_required" | "unavailable" };

// An organization save must never claim another organization's email address,
// change an existing mailbox's credentials, or silently select a different
// provider. A new record is registration only, NOT a provisioned Titan mailbox.
export async function linkOrganizationMailbox(
  db: any,
  options: OrganizationMailboxLinkOptions,
  ensureProvider: (db: any) => Promise<string> = ensureDgtMailProvider,
): Promise<OrganizationMailboxLinkResult> {
  const email = options.emailAddress?.trim().toLowerCase();
  if (!email) return { status: "not_requested" };
  const countryBranchId = options.countryBranchId || null;
  const cityBranchId = options.cityBranchId || null;
  const validScope = Boolean(options.countryId) && (
    (options.scope === "country" && !countryBranchId && !cityBranchId) ||
    (options.scope === "country_branch" && Boolean(countryBranchId) && !cityBranchId) ||
    (options.scope === "city_branch" && Boolean(countryBranchId) && Boolean(cityBranchId))
  );
  // Deliberately accept the conventional office-address alphabet only; no
  // wildcards or control characters in a PostgREST lookup.
  if (!validScope || !/^[a-z0-9][a-z0-9._+%-]*@[a-z0-9]+(?:[.-][a-z0-9]+)+$/.test(email)) {
    return { status: "invalid" };
  }
  const domain = email.slice(email.lastIndexOf("@") + 1);
  const pattern = email.replace(/[\\%_]/g, "\\$&");
  const findExisting = async () => {
    const { data, error } = await db.from("erp_email_accounts")
      .select("id,scope,country_id,country_branch_id,city_branch_id")
      .ilike("email_address", pattern).is("deleted_at", null).maybeSingle();
    if (error) throw new Error("mailbox lookup failed");
    return data;
  };
  const resultForExisting = (row: any): OrganizationMailboxLinkResult =>
    row.scope === options.scope && row.country_id === options.countryId &&
    (row.country_branch_id ?? null) === countryBranchId &&
    (row.city_branch_id ?? null) === cityBranchId
      ? { status: "already_linked", accountId: row.id }
      : { status: "conflict" };

  try {
    const existing = await findExisting();
    if (existing) return resultForExisting(existing);

    let providerId: string | null = null;
    if (domain === "dgt.llc") {
      // The same canonical provider is used by Mail Management's explicit
      // credential form. It stores server configuration only, not credentials.
      providerId = await ensureProvider(db);
    } else {
      const { data, error } = await db.from("erp_email_providers")
        .select("id").eq("domain", domain).is("deleted_at", null)
        .eq("is_active", true).maybeSingle();
      if (error) return { status: "unavailable" };
      providerId = data?.id ?? null;
    }
    if (!providerId) return { status: "provider_required" };

    const { data, error } = await db.from("erp_email_accounts").insert({
      country_id: options.countryId,
      country_branch_id: countryBranchId,
      city_branch_id: cityBranchId,
      provider_id: providerId,
      scope: options.scope,
      display_name: options.displayName.trim(),
      email_address: email,
      admin_email: options.adminEmail ? options.adminEmail.trim().toLowerCase() : null,
      cc_super_admin: true,
      cc_country_admin: true,
      is_active: options.isActive !== false,
      // Existing branch forms may supply encrypted SMTP settings when
      // registering a previously unknown address. Never overwrite a row's
      // saved settings or encrypted credential columns on a later branch edit.
      settings: options.settings ?? {},
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }).select("id").single();
    if (!error && data?.id) return { status: "registered", accountId: data.id };
    if (error?.code === "23505") {
      const concurrent = await findExisting();
      return concurrent ? resultForExisting(concurrent) : { status: "conflict" };
    }
    return { status: "unavailable" };
  } catch {
    // Organization metadata is already saved in the callers. Report the
    // mailbox-link failure separately, never retry the entire branch creation
    // or expose provider/credential errors to the browser.
    return { status: "unavailable" };
  }
}

export async function linkEmailAccount(options: OrganizationMailboxLinkOptions): Promise<OrganizationMailboxLinkResult> {
  try {
    return await linkOrganizationMailbox(createSupabaseAdminClient(), options);
  } catch {
    return { status: "unavailable" };
  }
}
