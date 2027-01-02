import type { DgtConversation, DgtDirectory, DgtDirectoryUser, DgtMessage } from "@/lib/dgt-connect/types";

const same = (a: DgtMessage, b: DgtMessage) =>
  a.readCount === b.readCount && a.deliveredCount === b.deliveredCount && a.deletedAt === b.deletedAt && a.translated?.text === b.translated?.text;

/** Puts the newest page into the thread: earlier pages already loaded stay, and so does a message sent a moment ago. */
export function mergeLatest(shown: DgtMessage[], latest: DgtMessage[]): DgtMessage[] {
  if (!latest.length) return shown;
  const fresh = new Map(latest.map((m) => [m.id, m]));
  const known = new Set(shown.map((m) => m.id));
  if (latest.every((m) => known.has(m.id)) && shown.every((m) => !fresh.has(m.id) || same(m, fresh.get(m.id)!))) return shown;
  const all = [...shown.filter((m) => !fresh.has(m.id)), ...latest];
  return all.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Everyone in the directory, once, with the branch (or country) they work in. */
export function peopleOf(directory: DgtDirectory | null): Array<DgtDirectoryUser & { place: string }> {
  if (!directory) return [];
  return [
    ...directory.globalUsers.map((u) => ({ ...u, place: "" })),
    ...directory.countries.flatMap((c) => [...c.countryUsers.map((u) => ({ ...u, place: c.name })), ...c.branches.flatMap((b) => b.users.map((u) => ({ ...u, place: b.name })))]),
  ];
}

export function findPeople(directory: DgtDirectory | null, query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return words.length ? peopleOf(directory).filter((p) => words.every((w) => `${p.name} ${p.place}`.toLowerCase().includes(w))) : [];
}

/** Today: the time. Any other day: the day too. */
export function messageTime(iso: string | null, now = new Date()): string {
  if (!iso) return "";
  const d = new Date(iso);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === now.toDateString() ? time : `${d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" })} ${time}`;
}

/** How long to wait before looking for new messages again (live events usually come first). */
export function nextLook(state: { hidden: boolean; open: boolean }): number {
  return state.hidden ? 25_000 : state.open ? 4_000 : 10_000;
}

export type { DgtConversation };
