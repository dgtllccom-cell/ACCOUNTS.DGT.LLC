import type { UiKey } from "@/lib/i18n/ui";

const TEST_NUMBER: [UiKey, string] = ["wa.err_test_number", "This is Meta's test number: it can write only to the 5 numbers listed in Meta. Connect a real number to write to everyone."];
const WINDOW: [UiKey, string] = ["wa.free_window", "Not sent, because it would cost money: this person has not written to you in the last 24 hours. Send it free from your own WhatsApp."];
const LIMIT: [UiKey, string] = ["wa.free_limit", "Not sent, because it would cost money: this month's free messages are used up. Send it free from your own WhatsApp."];
const ELSEWHERE: [UiKey, string] = ["wa.err_elsewhere", "This person already has a chat with the head office or another branch."];

/** Why a message was not sent, in words a person can act on: dictionary key and English. Null when only Meta's own text says it. */
export function sendProblem(error: string | null | undefined, code?: string | number): [UiKey, string] | null {
  const said = `${code ?? ""} ${error ?? ""}`;
  if (/131030|not in allowed list/i.test(said)) return TEST_NUMBER;
  if (/WINDOW_CLOSED|131047|re-engagement|24 hours/i.test(said)) return WINDOW;
  if (/FREE_LIMIT/.test(said)) return LIMIT;
  if (/CHAT_ELSEWHERE/.test(said)) return ELSEWHERE;
  return null;
}
