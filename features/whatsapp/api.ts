// features/whatsapp/api.ts
// Client-side fetch helpers for WhatsApp module API routes.

import { fromServer } from "./utils/from-server";
import type {
  WhatsAppAccount,
  WhatsAppConversation,
  WhatsAppMessage,
  ConversationDetail,
  ConversationFilters,
  SendMessagePayload
} from "./types";

const BASE = "/api/erp/whatsapp";

async function apiFetch<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", ...options?.headers }
  });
  const json = await res.json();
  if (!res.ok || !json.ok) {
    const err = new Error(json.error?.message ?? "API error") as Error & { code?: string };
    err.code = json.error?.code;
    throw err;
  }
  return fromServer<T>(json.data);
}

// ─── Accounts ─────────────────────────────────────────────────────────────────

export async function fetchWhatsAppAccounts(): Promise<WhatsAppAccount[]> {
  return apiFetch<WhatsAppAccount[]>(`${BASE}/accounts`);
}

export async function createWhatsAppAccount(data: {
  scope: string;
  countryId?: string | null;
  countryBranchId?: string | null;
  cityBranchId?: string | null;
  displayName: string;
  phoneNumber: string;
  phoneNumberId: string;
  wabaId: string;
  accessToken: string;
}): Promise<{ accountId: string }> {
  return apiFetch(`${BASE}/accounts`, {
    method: "POST",
    body: JSON.stringify(data)
  });
}

export async function updateWhatsAppAccount(
  id: string,
  data: { displayName?: string; isActive?: boolean; accessToken?: string }
): Promise<{ accountId: string }> {
  return apiFetch(`${BASE}/accounts/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data)
  });
}

export async function deleteWhatsAppAccount(id: string, typed: string): Promise<{ deleted: boolean }> {
  return apiFetch(`${BASE}/accounts/${id}?confirm=${encodeURIComponent(typed)}`, { method: "DELETE" });
}

export async function fetchRemovedWhatsAppAccounts(): Promise<{ id: string; displayName: string; phoneNumber: string }[]> {
  return apiFetch(`${BASE}/accounts?removed=1`);
}

export async function bringBackWhatsAppAccount(id: string): Promise<{ restored: boolean }> {
  return apiFetch(`${BASE}/accounts/${id}`, { method: "POST" });
}

// ─── Conversations ────────────────────────────────────────────────────────────

export async function fetchConversations(filters: ConversationFilters = {}): Promise<{
  conversations: WhatsAppConversation[];
  pagination: { page: number; limit: number; total: number; pages: number };
}> {
  const params = new URLSearchParams();
  if (filters.status) params.set("status", filters.status);
  if (filters.unread) params.set("unread", "1");
  if (filters.accountId) params.set("accountId", filters.accountId);
  if (filters.assignedUserId) params.set("assignedUserId", filters.assignedUserId);
  if (filters.countryId) params.set("countryId", filters.countryId);
  if (filters.cityBranchId) params.set("cityBranchId", filters.cityBranchId);
  if (filters.search) params.set("search", filters.search);
  if (filters.page) params.set("page", String(filters.page));
  if (filters.limit) params.set("limit", String(filters.limit));
  return apiFetch(`${BASE}/conversations?${params.toString()}`);
}

export async function fetchConversationDetail(id: string): Promise<ConversationDetail> {
  return apiFetch(`${BASE}/conversations/${id}`);
}

export async function updateConversation(
  id: string,
  data: { status?: string; assignedUserId?: string | null; labels?: string[] }
): Promise<{ conversationId: string; updated: boolean }> {
  return apiFetch(`${BASE}/conversations/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data)
  });
}

// ─── Messages ─────────────────────────────────────────────────────────────────

export async function fetchMessages(
  conversationId: string,
  page = 1,
  limit = 50
): Promise<{ messages: WhatsAppMessage[]; pagination: { page: number; total: number; pages: number } }> {
  return apiFetch(`${BASE}/conversations/${conversationId}/messages?page=${page}&limit=${limit}`);
}

export async function sendMessage(
  conversationId: string,
  payload: SendMessagePayload
): Promise<{ messageId: string; wamid?: string }> {
  return apiFetch(`${BASE}/conversations/${conversationId}/messages`, {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

async function sendForm<T>(url: string, form: FormData): Promise<T> {
  const res = await fetch(url, { method: "POST", body: form });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) throw Object.assign(new Error(json?.error?.message ?? "API error"), { code: json?.error?.code });
  return json.data as T;
}

/** A picture or document into one chat; the text becomes its caption. */
export async function sendFile(conversationId: string, file: File, caption: string): Promise<{ messageId: string }> {
  const form = new FormData();
  form.set("file", file);
  if (caption) form.set("caption", caption);
  return sendForm(`${BASE}/conversations/${conversationId}/messages/file`, form);
}

export type BroadcastResult = { phone: string; ok: boolean; error?: string; code?: number | string };

/** One message (and optionally one file) to up to ten numbers. */
export async function sendBroadcast(numbers: string[], text: string, file: File | null, names?: string[]): Promise<{ results: BroadcastResult[] }> {
  const form = new FormData();
  form.set("numbers", JSON.stringify(numbers));
  form.set("text", text);
  if (names) form.set("names", JSON.stringify(names));
  if (file) form.set("file", file);
  return sendForm(`${BASE}/broadcast`, form);
}

// ─── Contacts ─────────────────────────────────────────────────────────────────

export async function fetchContactByPhone(phone: string, countryId?: string) {
  const params = new URLSearchParams({ phone });
  if (countryId) params.set("countryId", countryId);
  return apiFetch(`${BASE}/contacts?${params.toString()}`);
}

export async function startNewConversation(phone: string, name?: string): Promise<{ conversationId: string }> {
  return apiFetch(`${BASE}/conversations`, {
    method: "POST",
    body: JSON.stringify(name ? { phone, name } : { phone })
  });
}
