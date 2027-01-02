import type { WhatsAppConversation } from "../types";

const isNumber = (text: string) => /^[+\d\s()-]+$/.test(text);

/**
 * Who a chat is with: the ERP account's name and number. Someone without an account shows the name they use on
 * WhatsApp; only when there is no name at all is the phone number shown, so that two strangers can be told apart.
 */
export function contactName(conversation: Pick<WhatsAppConversation, "contact" | "erpAccounts">, unknown: string): { name: string; account: string; more: number } {
  const accounts = conversation.erpAccounts ?? [];
  if (accounts.length) return { name: accounts[0].name, account: accounts[0].number, more: accounts.length - 1 };
  const c = conversation.contact;
  const name = [c?.displayName, c?.waProfileName].find((n) => n && !isNumber(n));
  return { name: name || c?.phoneNumber || unknown, account: "", more: 0 };
}
