/**
 * Optional outgoing relay. When configured (server environment only), mail from the company domain is
 * sent through the relay instead of the mailbox provider's SMTP server. Receiving (IMAP) is unchanged.
 *
 *   MAIL_RELAY_HOST, MAIL_RELAY_PORT (465 or 587), MAIL_RELAY_USER, MAIL_RELAY_PASSWORD,
 *   MAIL_RELAY_DOMAIN (default "dgt.llc")
 */
export type SmtpRelay = { host: string; port: number; secure: boolean; user: string; pass: string };

export function smtpRelayFor(emailAddress: string): SmtpRelay | null {
  const host = process.env.MAIL_RELAY_HOST?.trim();
  const user = process.env.MAIL_RELAY_USER?.trim();
  const pass = process.env.MAIL_RELAY_PASSWORD;
  if (!host || !user || !pass) return null;

  const domain = (process.env.MAIL_RELAY_DOMAIN?.trim() || "dgt.llc").toLowerCase();
  if ((emailAddress.split("@")[1] || "").toLowerCase() !== domain) return null;

  const port = Number(process.env.MAIL_RELAY_PORT) || 587;
  return { host, port, secure: port === 465, user, pass };
}
