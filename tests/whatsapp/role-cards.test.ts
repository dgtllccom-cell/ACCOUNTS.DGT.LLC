import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WhatsAppRoleCards } from "@/features/whatsapp/components/whatsapp-role-cards";

describe("WhatsApp account role cards", () => {
  it("shows all three cards even when owner/company numbers are missing", () => {
    const html = renderToStaticMarkup(createElement(WhatsAppRoleCards, {
      groups: [{ role: "E", numbers: ["+971501112222"] }],
      groupTitle: role => ({ E: "Account", O: "Owner", C: "Company" })[role],
      groupNames: { E: "Sample account", O: "Sample owner", C: "Sample company" },
      chatLabel: "Message", emptyLabel: "Nothing saved yet",
      hrefFor: phone => "/dashboard/messages/whatsapp?phone=" + phone.replace(/\D/g, ""),
    }));
    for (const role of ["E", "O", "C"]) expect(html).toContain(`data-testid="wa-role-${role}"`);
    expect(html).toContain("Sample owner");
    expect(html).toContain("Sample company");
    expect(html.match(/Nothing saved yet/g)).toHaveLength(2);
    expect(html).toContain("/dashboard/messages/whatsapp?phone=971501112222");
    expect(html).toContain("E1");
  });
});
