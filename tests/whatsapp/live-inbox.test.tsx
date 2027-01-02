import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { mergeLatest } from "@/features/whatsapp/utils/merge-latest";
import { plainMime } from "@/lib/whatsapp/media";
import { ChatElsewhereError, openChat, pickAccount, sharedNumber } from "@/lib/whatsapp/outbound";
import { sendProblem } from "@/features/whatsapp/utils/send-problem";
import { MessageBubble } from "@/features/whatsapp/components/message-bubble";

(globalThis as any).React = React;
const msg = (over: object) => ({ id: "m1", direction: "inbound", messageType: "audio", status: "delivered", body: null, mediaUrl: null, createdAt: "2027-01-02T14:55:00Z", ...over }) as any;

describe("WhatsApp inbox", () => {
  it("adds new messages, refreshes the ticks and keeps older pages that were loaded", () => {
    const shown = [{ id: "old", s: 1 }, { id: "a", s: 1 }];
    expect(mergeLatest(shown, [{ id: "a", s: 2 }, { id: "b", s: 1 }])).toEqual([{ id: "old", s: 1 }, { id: "a", s: 2 }, { id: "b", s: 1 }]);
  });
  it("knows Meta's voice note type", () => {
    expect(plainMime("audio/ogg; codecs=opus")).toBe("audio/ogg");
  });
  it("plays voice messages and videos that have a file", () => {
    expect(renderToStaticMarkup(<MessageBubble message={msg({ mediaUrl: "/f" })} prevMessage={null} />)).toContain("<audio controls");
    expect(renderToStaticMarkup(<MessageBubble message={msg({ messageType: "video", mediaUrl: "/f" })} prevMessage={null} />)).toContain("<video controls");
    expect(renderToStaticMarkup(<MessageBubble message={msg({})} prevMessage={null} />)).not.toContain("<audio");
  });
});

describe("a branch without its own number", () => {
  const company = { id: "co", phone_number_id: "1", access_token: "t", display_name: "DGT", phone_number: "+1" };
  const tables: Record<string, any> = { whatsapp_accounts: company, city_branches: { id: "dxb", country_id: "ae", country_branch_id: "ae-main" } };
  const db = { from: (table: string) => {
    const q: any = { or: () => Object.assign(q, { then: (ok: any) => ok({ data: [] }) }), maybeSingle: async () => ({ data: tables[table] ?? null }) };
    for (const m of ["select", "eq", "is", "in", "limit"]) q[m] = () => q;
    return q;
  } };
  const user = { isSuperAdmin: false, roles: ["city_branch_admin"], countryIds: ["ae"], countryBranchIds: [], cityBranchIds: ["dxb"] };

  it("writes from the company's number, and the chat belongs to the branch", async () => {
    expect(await pickAccount(db, user)).toMatchObject({ id: "co", country_id: "ae", country_branch_id: "ae-main", city_branch_id: "dxb" });
  });
  it("is told about the number but never given the token", async () => {
    const seen = await sharedNumber(db, user);
    expect(seen).toMatchObject({ id: "co", shared: true });
    expect(JSON.stringify(seen)).not.toContain("access_token");
  });
  it("gives nothing to someone without a branch or country", async () => {
    expect(await pickAccount(db, { ...user, cityBranchIds: [] })).toBeNull();
  });
  it("does not let a branch write into the head office's chat", async () => {
    tables.whatsapp_contacts = { id: "k", phone_number: "+971500000000" };
    tables.whatsapp_conversations = { id: "c", country_id: null, country_branch_id: null, city_branch_id: null };
    const account = (await pickAccount(db, user))!;
    await expect(openChat(db, account, "+971501234567", user)).rejects.toThrow(ChatElsewhereError);
  });
  it("explains Meta's refusals", () => {
    expect(sendProblem("(#131030) Recipient phone number not in allowed list")?.[0]).toBe("wa.err_test_number");
    expect(sendProblem("x", "CHAT_ELSEWHERE")?.[0]).toBe("wa.err_elsewhere");
    expect(sendProblem("something else")).toBeNull();
  });
});
