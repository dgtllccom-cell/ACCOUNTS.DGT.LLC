import { describe, it, expect, afterEach, vi } from "vitest";
import { smtpRelayFor } from "@/lib/email/smtp-relay";

afterEach(() => vi.unstubAllEnvs());

function configure(port = "587") {
  vi.stubEnv("MAIL_RELAY_HOST", "relay.example.test");
  vi.stubEnv("MAIL_RELAY_PORT", port);
  vi.stubEnv("MAIL_RELAY_USER", "relay-user");
  vi.stubEnv("MAIL_RELAY_PASSWORD", "relay-test-value");
}

describe("outgoing mail relay", () => {
  it("is off unless host, user and password are all set", () => {
    vi.stubEnv("MAIL_RELAY_HOST", "relay.example.test");
    expect(smtpRelayFor("quetta@dgt.llc")).toBeNull();
  });

  it("is used for the company domain only", () => {
    configure();
    expect(smtpRelayFor("quetta@dgt.llc")).toMatchObject({ host: "relay.example.test", port: 587, secure: false });
    expect(smtpRelayFor("someone@gmail.com")).toBeNull();
  });

  it("uses TLS from the start on port 465", () => {
    configure("465");
    expect(smtpRelayFor("dubai@dgt.llc")?.secure).toBe(true);
  });
});
