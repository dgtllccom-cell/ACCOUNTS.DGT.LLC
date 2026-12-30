import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";
import { withLocalPg } from "@/lib/db/local-postgres";

function getVaultKey(): Buffer {
  const secret =
    process.env.ERP_PASSWORD_VAULT_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SESSION_SECRET ||
    "dgt-erp-vault-fallback-key";
  return createHash("sha256").update(secret).digest();
}

export function encryptVaultPassword(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getVaultKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64")}.${tag.toString("base64")}.${encrypted.toString("base64")}`;
}

export function decryptVaultPassword(payload: string): string | null {
  try {
    const [ivB64, tagB64, encB64] = String(payload || "").split(".");
    if (!ivB64 || !tagB64 || !encB64) return null;
    const decipher = createDecipheriv("aes-256-gcm", getVaultKey(), Buffer.from(ivB64, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(encB64, "base64")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}

async function ensureVaultTable(sql: any) {
  await sql`
    CREATE TABLE IF NOT EXISTS public.user_password_vault (
      user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
      ciphertext text NOT NULL,
      updated_by uuid,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;
}

export async function saveVaultedPassword(userId: string, plainPassword: string, updatedBy?: string | null) {
  if (!userId || !plainPassword) return;
  const ciphertext = encryptVaultPassword(plainPassword);
  try {
    await withLocalPg(async (sql) => {
      await ensureVaultTable(sql);
      await sql`
        INSERT INTO public.user_password_vault (user_id, ciphertext, updated_by, updated_at)
        VALUES (${userId}::uuid, ${ciphertext}, ${updatedBy || null}::uuid, now())
        ON CONFLICT (user_id) DO UPDATE SET
          ciphertext = EXCLUDED.ciphertext,
          updated_by = EXCLUDED.updated_by,
          updated_at = now()
      `;
    });
  } catch {
    // Non-blocking: auth update already succeeded
  }
}

export async function readVaultedPassword(userId: string): Promise<string | null> {
  if (!userId) return null;
  try {
    const row = await withLocalPg(async (sql) => {
      await ensureVaultTable(sql);
      const rows = await sql<{ ciphertext: string }[]>`
        SELECT ciphertext FROM public.user_password_vault WHERE user_id = ${userId}::uuid LIMIT 1
      `;
      return rows[0] ?? null;
    });
    return row?.ciphertext ? decryptVaultPassword(row.ciphertext) : null;
  } catch {
    return null;
  }
}
