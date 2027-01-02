import { t } from "@/lib/i18n/ui";
import { getRequestLanguage } from "@/lib/i18n/server";
import { typedMatches } from "@/lib/channels/typed-confirmation";
import { smtpRelayFor } from "@/lib/email/smtp-relay";
import { ensureDgtMailProvider } from "@/lib/email/ensure-dgt-mail-provider";
import { canAccessScopedMailbox, canViewMailboxDirectory, mailboxOrganization } from "@/lib/email/mailbox-scope";
import { NextRequest, NextResponse } from "next/server";
import { getErpSessionForApi } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { encrypt, decrypt } from "@/lib/crypto";
import { ImapFlow } from "imapflow";
import nodemailer from "nodemailer";

export const dynamic = "force-dynamic";

/**
 * GET - List all mailboxes (Super Admin only)
 * SECURITY: Deliberately excludes imap_password_encrypted, smtp_password_encrypted
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getErpSessionForApi();
    if (!session) {
      console.log("[mailbox-api] No session found - returning 401");
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.log("[mailbox-api] Session found:", !!session, "SuperAdmin:", session.isSuperAdmin);
    if (!canViewMailboxDirectory(session)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const admin = createSupabaseAdminClient() as any;
    if (new URL(request.url).searchParams.get("removed") === "1") {
      if (!session.isSuperAdmin) return NextResponse.json({ removed: [] });
      const [gone, live] = [
        await admin.from("erp_email_accounts").select("id, email_address, display_name").not("deleted_at", "is", null).order("deleted_at", { ascending: false }),
        await admin.from("erp_email_accounts").select("email_address").is("deleted_at", null)
      ];
      if (gone.error) throw new Error(gone.error.message);
      const taken = new Set<string>((live.data ?? []).map((r: any) => r.email_address.toLowerCase()));
      return NextResponse.json({ removed: (gone.data ?? []).filter((r: any) => !taken.has(r.email_address.toLowerCase()) && taken.add(r.email_address.toLowerCase())) });
    }
    const { data: mailboxes, error } = await admin
      .from("erp_email_accounts")
      .select(`
        id, email_address, display_name, is_active,
        storage_quota_mb, storage_used_mb, plan_type,
        assigned_user_id, assigned_branch_id, suspended_at, suspended_reason,
        last_connection_test, last_connection_status, last_connection_error,
        scope, country_id, country_branch_id, city_branch_id, imap_host, imap_port, smtp_host, smtp_port,
        imap_password_encrypted, smtp_password_encrypted,
        created_at, updated_at
      `)
      .is("deleted_at", null)
      .order("created_at");

    if (error) throw new Error(error.message);

    const [countriesRes, branchesRes, citiesRes] = await Promise.all([
      admin.from("countries").select("id, name").is("deleted_at", null).order("name"),
      admin.from("country_branches").select("id, name, country_id").is("deleted_at", null).order("name"),
      admin.from("city_branches").select("id, name, city_name, country_id, country_branch_id").is("deleted_at", null).order("name")
    ]);
    const allowed = (mailboxes ?? []).filter((mb: any) => canAccessScopedMailbox(session, mailboxOrganization(mb)));
    const scopeOptions = {
      countries: countriesRes.data ?? [],
      countryBranches: branchesRes.data ?? [],
      cityBranches: citiesRes.data ?? []
    };

    // Mail volume per mailbox (from the mail activity log)
    const { data: activityRows } = allowed.length ? await admin
      .from("erp_email_messages")
      .select("email_account_id, direction, created_at")
      .in("direction", ["outgoing", "incoming"])
      .is("deleted_at", null)
      .in("email_account_id", allowed.map((mb: { id: string }) => mb.id))
      .order("created_at", { ascending: false })
      .limit(20000) : { data: [] };
    const volume = new Map<string, { sent: number; received: number; lastSent: string | null; lastReceived: string | null }>();
    for (const row of activityRows ?? []) {
      const v = volume.get(row.email_account_id) ?? { sent: 0, received: 0, lastSent: null, lastReceived: null };
      if (row.direction === "outgoing") {
        v.sent += 1;
        v.lastSent = v.lastSent ?? row.created_at;
      } else {
        v.received += 1;
        v.lastReceived = v.lastReceived ?? row.created_at;
      }
      volume.set(row.email_account_id, v);
    }
    const nameOf = (list: any[], id: string | null) => (id ? list.find((x: any) => x.id === id)?.name ?? null : null);

    // SECURITY: never send encrypted passwords to the browser, only whether one is saved
    const safe = allowed.map((mb: any) => {
      const hasPassword = Boolean(mb.imap_password_encrypted && mb.smtp_password_encrypted);
      delete mb.imap_password_encrypted;
      delete mb.smtp_password_encrypted;
      if (!session.isSuperAdmin) delete mb.last_connection_error;
      const v = volume.get(mb.id);
      return {
        ...mb,
        has_password: hasPassword,
        sent_count: v?.sent ?? 0,
        received_count: v?.received ?? 0,
        last_sent_at: v?.lastSent ?? null,
        last_received_at: v?.lastReceived ?? null,
        country_name: nameOf(scopeOptions.countries, mb.country_id),
        branch_name: nameOf(scopeOptions.countryBranches, mb.country_branch_id),
        city_branch_name: nameOf(scopeOptions.cityBranches, mb.city_branch_id)
      };
    });

    return NextResponse.json({ data: { mailboxes: safe, scopeOptions: session.isSuperAdmin ? scopeOptions : undefined }, ok: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

/**
 * POST - Create or update mailbox with credentials
 * Body: { emailAddress, displayName, imapPassword, smtpPassword, ... }
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getErpSessionForApi();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!session.isSuperAdmin) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const {
      emailAddress,
      displayName,
      provider: requestedProvider = "titan",
      imapHost: customImapHost,
      imapPort: customImapPort,
      imapUsername,
      imapPassword,
      smtpHost: customSmtpHost,
      smtpPort: customSmtpPort,
      smtpUsername,
      smtpPassword,
      storageQuotaMb,
      planType,
      assignedUserId,
      assignedBranchId,
      countryId,
      branchId,
      cityBranchId,
    } = body;

    if (!emailAddress) {
      return NextResponse.json({ error: "emailAddress required" }, { status: 400 });
    }

    // A Gmail address can never log in to Titan: use Gmail even if the form still says Titan.
    const providerName =
      requestedProvider === "titan" && /@(gmail|googlemail)\.com$/i.test(String(emailAddress).trim())
        ? "gmail"
        : requestedProvider;

    // Auto-fill server settings from provider
    let imapHost = customImapHost || "imap.titan.email";
    let imapPort = customImapPort || 993;
    let smtpHost = customSmtpHost || "smtp.titan.email";
    let smtpPort = customSmtpPort || 587;  // Titan STARTTLS

    if (providerName === "titan") {
      imapHost = "imap.titan.email";
      imapPort = 993;
      smtpHost = "smtp.titan.email";
      smtpPort = 465;  // 465 SSL (not 587 STARTTLS)
    } else if (providerName === "gmail") {
      // Gmail / Google Workspace: needs an App Password (2-step verification), not the normal password.
      imapHost = "imap.gmail.com";
      imapPort = 993;
      smtpHost = "smtp.gmail.com";
      smtpPort = 465;
    } else if (providerName === "custom") {
      if (!customImapHost || !customSmtpHost) {
        return NextResponse.json(
          { error: "Custom provider requires imapHost and smtpHost" },
          { status: 400 }
        );
      }
    }

    const admin = createSupabaseAdminClient() as any;

    // Editing an existing mailbox: the password may be left empty to keep the saved one.
    const { data: existingEarly } = await admin
      .from("erp_email_accounts")
      .select("id, imap_password_encrypted, smtp_password_encrypted, settings")
      .eq("email_address", String(emailAddress).toLowerCase())
      .is("deleted_at", null)
      .limit(1)
      .maybeSingle();
    const keepPasswords = !imapPassword && Boolean(existingEarly?.imap_password_encrypted);
    if (!keepPasswords && !imapPassword && body.registerOnly !== true) {
      return NextResponse.json({ error: "Password is required" }, { status: 400 });
    }
    const effectiveSmtpPassword = smtpPassword || imapPassword;

    // Scope (where this mailbox belongs): resolved from the chosen city branch / branch / country.
    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const asId = (v: unknown) => (typeof v === "string" && UUID_RE.test(v) ? v : null);
    let scopeColumns: Record<string, unknown> = {};
    if ("countryId" in body || "branchId" in body || "cityBranchId" in body) {
      let cId = asId(countryId);
      let bId = asId(branchId);
      const cityId = asId(cityBranchId);
      if (cityId) {
        const { data: city } = await admin.from("city_branches").select("country_id, country_branch_id").eq("id", cityId).maybeSingle();
        if (!city) return NextResponse.json({ error: "City branch not found" }, { status: 400 });
        cId = city.country_id ?? cId;
        bId = city.country_branch_id ?? bId;
      } else if (bId) {
        const { data: br } = await admin.from("country_branches").select("country_id").eq("id", bId).maybeSingle();
        if (!br) return NextResponse.json({ error: "Branch not found" }, { status: 400 });
        cId = br.country_id ?? cId;
      }
      scopeColumns = {
        scope: cityId ? "city_branch" : bId ? "country_branch" : cId ? "country" : "super_admin",
        country_id: cId,
        country_branch_id: bId,
        city_branch_id: cityId
      };
    }

    // Register only: create the mailbox record (name + where it belongs) without a password.
    // The password is added later by editing the mailbox; nothing is tested or sent now.
    if (body.registerOnly === true) {
      if (existingEarly) {
        return NextResponse.json({ error: "This mailbox already exists" }, { status: 409 });
      }
      const providerId = await ensureDgtMailProvider(admin);
      const { data: registered, error: regError } = await admin
        .from("erp_email_accounts")
        .insert({
          provider_id: providerId,
          email_address: String(emailAddress).toLowerCase(),
          display_name: displayName || emailAddress,
          is_active: true,
          scope: "super_admin",
          ...scopeColumns,
          storage_quota_mb: storageQuotaMb || 5000,
          plan_type: planType || "free"
        })
        .select("id, email_address")
        .single();
      if (regError) throw new Error(regError.message);
      return NextResponse.json({ data: { mailbox: registered, registered: true }, ok: true }, { status: 201 });
    }

    // Test credentials before saving (optional: skip with skipConnectionTest flag)
    let testResult: any = { success: true, imap: true, smtp: true };

    if (body.skipConnectionTest !== true) {
      // Editing without typing a password re-tests the saved one (so a fixed Titan account can be re-checked)
      let testImapPass = imapPassword;
      let testSmtpPass = effectiveSmtpPassword;
      if (keepPasswords) {
        try {
          testImapPass = decrypt(existingEarly.imap_password_encrypted);
          testSmtpPass = existingEarly.smtp_password_encrypted ? decrypt(existingEarly.smtp_password_encrypted) : testImapPass;
        } catch {
          return NextResponse.json({ error: "Saved password could not be read; please type the password again" }, { status: 400 });
        }
      }
      testResult = await testConnection(
        imapHost,
        imapPort,
        imapUsername || emailAddress,
        testImapPass,
        smtpHost,
        smtpPort,
        smtpUsername || emailAddress,
        testSmtpPass
      );
      // Inbox (IMAP) must work. If only SMTP is rejected we still save, so the inbox and the
      // Received box work, and report the sending problem clearly instead of losing the password.
      if (!testResult.imap) {
        return NextResponse.json(
          { error: `Connection test failed: ${testResult.error}` },
          { status: 400 }
        );
      }
    }

    // Mailboxes on another server (Gmail / custom) keep their own host and port.
    const hostColumns = providerName === "gmail" || providerName === "custom"
      ? { imap_host: imapHost, imap_port: imapPort, smtp_host: smtpHost, smtp_port: smtpPort }
      : { imap_host: null, imap_port: null, smtp_host: null, smtp_port: testResult.smtp && testResult.smtpPortUsed && testResult.smtpPortUsed !== 465 ? testResult.smtpPortUsed : null };
    if ((providerName === "gmail" || providerName === "custom") && testResult.smtp && testResult.smtpPortUsed) {
      (hostColumns as any).smtp_port = testResult.smtpPortUsed;
    }

    // Encrypt passwords
    const imapEncrypted = keepPasswords ? null : encrypt(imapPassword);
    const smtpEncrypted = keepPasswords ? null : encrypt(effectiveSmtpPassword);
    const passwordColumns = keepPasswords
      ? {
          last_connection_test: new Date(),
          last_connection_status: testResult.smtp === false ? "smtp_failed" : "success",
          last_connection_error: testResult.smtp === false ? testResult.error ?? null : null
        }
      : {
          imap_password_encrypted: imapEncrypted,
          smtp_password_encrypted: smtpEncrypted,
          last_connection_test: new Date(),
          last_connection_status: testResult.smtp === false ? "smtp_failed" : "success",
          last_connection_error: testResult.smtp === false ? testResult.error ?? null : null
        };

    // Explicit Super Admin save: recover a missing provider without modifying an existing one.
    const providerId = await ensureDgtMailProvider(admin);

    // Try to find existing mailbox, then update or insert
    const normalizedEmail = emailAddress.toLowerCase();
    const { data: existing } = await admin
      .from("erp_email_accounts")
      .select("id")
      .eq("email_address", normalizedEmail)
      .limit(1)
      .single();

    let mailbox;
    let upsertError;

    if (existing) {
      // Update existing
      const { data: updated, error: updateError } = await admin
        .from("erp_email_accounts")
        .update({
          provider_id: providerId,
          display_name: displayName || emailAddress,
          is_active: true,
          ...passwordColumns,
          ...hostColumns,
          ...scopeColumns,
          settings: cleanLegacyServerSettings(existingEarly?.settings),
          storage_quota_mb: storageQuotaMb || 5000,
          plan_type: planType || "free",
          assigned_user_id: assignedUserId,
          assigned_branch_id: assignedBranchId,
        })
        .eq("id", existing.id)
        .select("id, email_address")
        .single();
      mailbox = updated;
      upsertError = updateError;
    } else {
      // Insert new
      const { data: inserted, error: insertError } = await admin
        .from("erp_email_accounts")
        .insert({
          provider_id: providerId,
          email_address: normalizedEmail,
          display_name: displayName || emailAddress,
          is_active: true,
          scope: "super_admin",
          ...passwordColumns,
          ...hostColumns,
          ...scopeColumns,
          storage_quota_mb: storageQuotaMb || 5000,
          plan_type: planType || "free",
          assigned_user_id: assignedUserId,
          assigned_branch_id: assignedBranchId,
        })
        .select("id, email_address")
        .single();
      mailbox = inserted;
      upsertError = insertError;
    }

    if (upsertError) throw new Error(upsertError.message);

    // Audit log (SECURITY: excludes all password fields)
    await admin.from("erp_email_account_audit").insert({
      account_id: mailbox.id,
      action: "credential_set",
      action_by: session.userId,
      notes: `Credentials configured for ${emailAddress}`,
      old_values: null,
      new_values: {
        email_address: emailAddress,
        display_name: displayName || emailAddress,
        storage_quota_mb: storageQuotaMb || 5000,
        plan_type: planType || "free",
        assigned_user_id: assignedUserId || null,
        assigned_branch_id: assignedBranchId || null
      }
    });

    return NextResponse.json(
      { data: { mailbox, connectionStatus: testResult }, ok: true },
      { status: 201 }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

/**
 * DELETE ?id=<mailbox id> - Super Admin only. Soft delete: the row is hidden (deleted_at) and switched off,
 * the old messages in the mail log stay for the audit trail.
 */
export async function DELETE(request: NextRequest) {
  try {
    const session = await getErpSessionForApi();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!session.isSuperAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const id = new URL(request.url).searchParams.get("id") || "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      return NextResponse.json({ error: "Valid mailbox id required" }, { status: 400 });
    }

    const admin = createSupabaseAdminClient() as any;
    const { data: existing } = await admin.from("erp_email_accounts").select("id, email_address").eq("id", id).is("deleted_at", null).maybeSingle();
    if (!existing) return NextResponse.json({ error: "Mailbox not found" }, { status: 404 });
    if (!typedMatches(existing.email_address, new URL(request.url).searchParams.get("confirm"))) {
      return NextResponse.json({ error: t(await getRequestLanguage(), "guard.type_to_confirm", "To remove it, type this exactly:") }, { status: 422 });
    }

    const { error } = await admin
      .from("erp_email_accounts")
      .update({ deleted_at: new Date().toISOString(), is_active: false })
      .eq("id", id);
    if (error) throw new Error(error.message);

    // Best-effort audit record (never blocks the delete)
    try {
      await admin.from("erp_email_account_audit").insert({
        account_id: id,
        action: "deleted",
        action_by: session.userId,
        notes: `Mailbox ${existing.email_address} deleted by Super Admin`,
        old_values: { email_address: existing.email_address },
        new_values: null
      });
    } catch {
      /* audit table may restrict action values */
    }

    return NextResponse.json({ ok: true, data: { id, email_address: existing.email_address } });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

/**
 * PATCH ?id=<mailbox id>&action=toggle_suspend  body { isActive: boolean } - Super Admin only.
 */
export async function PATCH(request: NextRequest) {
  try {
    const session = await getErpSessionForApi();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!session.isSuperAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const sp = new URL(request.url).searchParams;
    const id = sp.get("id") || "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) || !["toggle_suspend", "bring_back"].includes(sp.get("action") || "")) {
      return NextResponse.json({ error: "Valid mailbox id and action required" }, { status: 400 });
    }
    if (sp.get("action") === "bring_back") {
      const db = createSupabaseAdminClient() as any;
      const { data: gone } = await db.from("erp_email_accounts").select("id, email_address").eq("id", id).not("deleted_at", "is", null).maybeSingle();
      if (!gone) return NextResponse.json({ error: "Mailbox is not in the removed list" }, { status: 404 });
      const { error: back } = await db.from("erp_email_accounts").update({ deleted_at: null, is_active: true }).eq("id", id);
      if (back) return NextResponse.json({ error: back.code === "23505" ? "This address is already connected" : back.message }, { status: back.code === "23505" ? 409 : 500 });
      await db.from("erp_email_account_audit").insert({ account_id: id, action: "brought_back", action_by: session.userId, notes: `Mailbox ${gone.email_address} brought back by Super Admin` });
      return NextResponse.json({ ok: true });
    }
    const { isActive } = await request.json();
    const admin = createSupabaseAdminClient() as any;
    const { error } = await admin
      .from("erp_email_accounts")
      .update({
        is_active: Boolean(isActive),
        suspended_at: isActive ? null : new Date().toISOString(),
        suspended_reason: isActive ? null : "Suspended by Super Admin"
      })
      .eq("id", id)
      .is("deleted_at", null);
    if (error) throw new Error(error.message);
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

/**
 * Test IMAP and SMTP connection with configurable servers
 * Titan: IMAP=993/SSL, SMTP=587/STARTTLS
 */
async function testConnection(
  imapHost: string,
  imapPort: number,
  imapUser: string,
  imapPass: string,
  smtpHost: string,
  smtpPort: number,
  smtpUser: string,
  smtpPass: string
): Promise<{ success: boolean; error?: string; imap?: boolean; smtp?: boolean; imapError?: string; smtpError?: string; smtpPortUsed?: number }> {
  let imapOk = false;
  let smtpOk = false;
  let imapError: string | undefined;
  let smtpError: string | undefined;

  // Test IMAP (always SSL on 993)
  try {
    const imap = new ImapFlow({
      host: imapHost,
      port: imapPort,
      secure: true,
      auth: { user: imapUser, pass: imapPass },
      logger: false,
      tls: { rejectUnauthorized: false }
    });
    await imap.connect();
    await imap.logout();
    imapOk = true;
  } catch (err: any) {
    imapError = err?.responseText || err?.message || "IMAP login failed";
  }

  // Test SMTP — SSL on 465, STARTTLS on 587. Try the configured port first, then the other one,
  // and remember which port worked (some providers only accept one of them for a mailbox).
  let smtpPortUsed: number | undefined;
  const smtpAttempts = Array.from(new Set([smtpPort, smtpPort === 465 ? 587 : 465]));
  const smtpErrors: string[] = [];
  // With a company relay configured, sending goes through it, so test that instead of the mailbox SMTP.
  const relay = smtpRelayFor(imapUser);
  if (relay) {
    try {
      await nodemailer
        .createTransport({ host: relay.host, port: relay.port, secure: relay.secure, auth: { user: relay.user, pass: relay.pass } })
        .verify();
      smtpOk = true;
    } catch (err: any) {
      smtpErrors.push(`relay: ${err?.message || "SMTP login failed"}`);
    }
  }
  for (const port of relay ? [] : smtpAttempts) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port,
        secure: port === 465,
        auth: { user: smtpUser, pass: smtpPass },
        tls: { rejectUnauthorized: false }
      });
      await transporter.verify();
      smtpOk = true;
      smtpPortUsed = port;
      break;
    } catch (err: any) {
      smtpErrors.push(`port ${port}: ${err?.message || "SMTP login failed"}`);
    }
  }
  if (!smtpOk) smtpError = smtpErrors.join(" | ");

  return {
    success: imapOk && smtpOk,
    imap: imapOk,
    smtp: smtpOk,
    smtpPortUsed,
    imapError,
    smtpError,
    error: !imapOk ? `IMAP (inbox) login failed: ${imapError}` : !smtpOk ? `SMTP (sending) login failed: ${smtpError}` : undefined
  };
}


/** Drop server/login leftovers written by the old Email Accounts form; the proper form owns these now. */
function cleanLegacyServerSettings(settings: unknown): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...((settings as Record<string, unknown>) ?? {}) };
  for (const key of ["smtpHost", "smtpPort", "smtpUser", "smtpPass", "imapHost", "imapPort", "imapUser", "imapPass", "sslSecure"]) {
    delete copy[key];
  }
  return copy;
}
