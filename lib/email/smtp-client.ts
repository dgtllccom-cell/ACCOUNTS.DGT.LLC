import nodemailer from "nodemailer";

export type SmtpConfig = {
  host: string;
  port: number;
  secure?: boolean; // true = port 465 direct TLS; false = STARTTLS (587) or plain (25)
  auth?: {
    user: string;
    pass: string;
  };
};

export type MailOptions = {
  from: string;
  to: string | string[];
  cc?: string | string[];
  bcc?: string | string[];
  subject: string;
  text?: string;
  html?: string;
  attachments?: Array<{
    filename: string;
    content: string; // Base64 encoded
    contentType?: string;
  }>;
};

/** Strip spaces from Gmail App Passwords (users often copy them with spaces). */
function stripAppPasswordSpaces(pass: string): string {
  if (!pass) return pass;
  // Gmail App Passwords are 16-char codes, often displayed as 4-char groups with spaces.
  const stripped = pass.replace(/\s/g, "");
  if (stripped.length === 16 && /^[a-z]+$/i.test(stripped)) return stripped;
  return pass;
}

/** Normalize SMTP config: auto-detect secure from port, strip Gmail App Password spaces. */
export function normalizeSmtpConfig(config: SmtpConfig): SmtpConfig {
  const port = config.port || 465;
  const secure = config.secure !== undefined ? config.secure : port === 465;
  const pass = config.auth?.pass ? stripAppPasswordSpaces(config.auth.pass) : config.auth?.pass;
  return {
    ...config,
    port,
    secure,
    auth: config.auth ? { ...config.auth, pass: pass! } : undefined,
  };
}

/** Turn low-level SMTP errors into user-friendly guidance. */
export function explainSmtpError(err: Error): Error {
  const msg = err.message || "";
  if (/535|authentication failed|invalid credentials/i.test(msg)) {
    if (/gmail/i.test(msg) || msg.includes("smtp.gmail.com")) {
      return new Error(
        "Gmail authentication failed (535). " +
        "Use an App Password (not your Gmail password): Google Account → Security → 2-Step Verification → App Passwords. " +
        "Copy the 16-character code without spaces."
      );
    }
    if (/titan/i.test(msg) || msg.includes("titan.email")) {
      return new Error(
        "Titan Mail authentication failed (535). " +
        "Check your Titan email password. If you recently changed it, update it here too."
      );
    }
    return new Error(`SMTP authentication failed (535). Check the username and password. Original: ${msg}`);
  }
  if (/ECONNREFUSED/i.test(msg)) {
    return new Error(`Cannot connect to SMTP server (connection refused). Check the host and port. Original: ${msg}`);
  }
  if (/ETIMEDOUT|ENOTFOUND/i.test(msg)) {
    return new Error(`SMTP server unreachable. Check the host name. Original: ${msg}`);
  }
  if (/certificate|TLS/i.test(msg)) {
    return new Error(`TLS/SSL error connecting to SMTP server. Try toggling SSL Secure. Original: ${msg}`);
  }
  return err;
}

export async function sendEmailDirect(config: SmtpConfig, options: MailOptions): Promise<string> {
  const normalized = normalizeSmtpConfig(config);
  const transporter = nodemailer.createTransport({
    host: normalized.host,
    port: normalized.port,
    secure: normalized.secure,
    auth: normalized.auth,
    tls: { rejectUnauthorized: false },
  });

  const toList = Array.isArray(options.to) ? options.to : [options.to];
  const attachments = (options.attachments || []).map((att) => ({
    filename: att.filename,
    content: att.content.replace(/^data:.*?;base64,/, ""),
    encoding: "base64" as const,
    contentType: att.contentType || "application/octet-stream",
  }));

  try {
    const info = await transporter.sendMail({
      from: options.from,
      to: toList.join(", "),
      cc: options.cc ? (Array.isArray(options.cc) ? options.cc.join(", ") : options.cc) : undefined,
      bcc: options.bcc ? (Array.isArray(options.bcc) ? options.bcc.join(", ") : options.bcc) : undefined,
      subject: options.subject,
      text: options.text,
      html: options.html,
      attachments: attachments.length ? attachments : undefined,
      encoding: "utf8",
    });
    return `Message sent. ID: ${info.messageId}`;
  } catch (err: any) {
    throw explainSmtpError(err instanceof Error ? err : new Error(String(err)));
  }
}

export async function testSmtpConnection(config: SmtpConfig): Promise<boolean> {
  const normalized = normalizeSmtpConfig(config);
  const transporter = nodemailer.createTransport({
    host: normalized.host,
    port: normalized.port,
    secure: normalized.secure,
    auth: normalized.auth,
    tls: { rejectUnauthorized: false },
  });

  try {
    await transporter.verify();
    return true;
  } catch (err: any) {
    throw explainSmtpError(err instanceof Error ? err : new Error(String(err)));
  }
}
