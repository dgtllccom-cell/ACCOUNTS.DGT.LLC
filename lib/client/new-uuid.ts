/**
 * A v4 UUID that also works where `crypto.randomUUID` does not exist.
 * Browsers expose randomUUID only in a secure context (https or localhost). Opening the ERP on its plain-http IP address
 * left it undefined, so "Save entry" threw before the request was sent and the button spun for ever.
 * getRandomValues is available everywhere; Math.random is only a last resort (an idempotency key needs uniqueness, not secrecy).
 */
export function newUuid(): string {
  const c: Crypto | undefined = typeof crypto !== "undefined" ? crypto : undefined;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === "function") c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
