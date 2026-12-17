import { describe, it, expect, vi, afterEach } from "vitest";
import { loadWebhookSecrets, subscribeWebhook } from "@/lib/whatsapp/webhook-config";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const db = (rows: unknown[]) => ({ from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: rows }) }) }) }) });

describe("incoming WhatsApp messages", () => {
  it("uses what the Super Admin saved when the server has no values", async () => {
    vi.stubEnv("META_WHATSAPP_APP_SECRET", "");
    vi.stubEnv("META_WHATSAPP_VERIFY_TOKEN", "");
    expect(await loadWebhookSecrets(db([{ verify_token: "v", settings: { appSecret: "s" } }]))).toEqual({ verifyToken: "v", appSecret: "s" });
    expect((await loadWebhookSecrets(db([]))).appSecret).toBe("");
  });

  it("subscribes at Meta without putting a secret in the address", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ json: async () => ({ success: true }) });
    vi.stubGlobal("fetch", fetchMock);
    expect(await subscribeWebhook({ appId: "123456", wabaId: "654321", accessToken: "tok", appSecret: "sec", verifyToken: "ver", callbackUrl: "https://erp.example/api/whatsapp/webhook" })).toBe(true);
    for (const [url] of fetchMock.mock.calls) {
      expect(new URL(url).host).toBe("graph.facebook.com");
      expect(url).not.toMatch(/sec|tok|ver=/);
    }
  });
});
