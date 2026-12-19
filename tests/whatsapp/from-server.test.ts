import { describe, it, expect } from "vitest";
import { fromServer } from "@/features/whatsapp/utils/from-server";

describe("WhatsApp server answers reach the screen under the names it reads", () => {
  it("renames account fields so a saved number shows as active with its name", () => {
    const [account] = fromServer<any[]>([{ display_name: "DGT Test", is_active: true, phone_number_id: "149", city_branches: { city_name: "Dubai" } }]);
    expect(account).toEqual({ displayName: "DGT Test", isActive: true, phoneNumberId: "149", cityBranch: { cityName: "Dubai" } });
  });

  it("renames joined records in chats and leaves activity data as written", () => {
    const out = fromServer<any>({ conversation: { unread_count: 2, whatsapp_contacts: { phone_number: "+9715" } }, activity: [{ event_data: { new_status: "open" } }] });
    expect(out.conversation).toEqual({ unreadCount: 2, contact: { phoneNumber: "+9715" } });
    expect(out.activity[0].eventData).toEqual({ new_status: "open" });
  });
});
