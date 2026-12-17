/**
 * Words the user changes on ONE print (heading, names, addresses, ports, vessel, notes). They go on the paper and into the saved copy;
 * the bill, the loading, the accounts and the stock are never touched. Quantities, weights, prices and totals are not here on purpose.
 */
import type { TradeDocumentInput, TradeParty } from "./types";

export const PARTY_EDIT_FIELDS = ["name", "address", "phone", "email", "taxId"] as const;
export const TRANSPORT_EDIT_FIELDS = ["blNumber", "vessel", "voyage", "portOfLoading", "portOfDischarge", "finalDestination", "marks"] as const;
export type PartyEdit = Partial<Record<(typeof PARTY_EDIT_FIELDS)[number], string>>;
export type DocumentEdits = {
  title?: string;
  seller?: PartyEdit; buyer?: PartyEdit; notifyParty?: PartyEdit;
  transport?: Partial<Record<(typeof TRANSPORT_EDIT_FIELDS)[number], string>>;
  containers?: string;
  paymentTerms?: string;
  notes?: string;
  /** lines added to the details box; the whole list */
  extraLines?: Array<{ label: string; value: string }>;
};
export const MAX_EXTRA_LINES = 8;

const clean = (v: string) => v.trim().slice(0, 600);
const said = (e?: Record<string, string | undefined>) => Object.fromEntries(Object.entries(e ?? {}).filter(([, v]) => v !== undefined).map(([k, v]) => [k, clean(v!) || null]));

function party(p: TradeParty | null | undefined, e?: PartyEdit): TradeParty | null | undefined {
  if (!e || !Object.values(e).some((v) => v !== undefined)) return p;
  // another company's name must not stand over the old company's account, address or tax number
  const other = e.name !== undefined && clean(e.name) !== String(p?.name ?? "").trim();
  return { ...(other ? { other: true } : p), ...said(e) };
}

export function applyDocumentEdits(input: TradeDocumentInput, e: DocumentEdits | null | undefined): TradeDocumentInput {
  if (!e) return input;
  return {
    ...input,
    ...(e.title !== undefined ? { customTitle: clean(e.title) || null } : {}),
    seller: party(input.seller, e.seller) ?? {},
    buyer: party(input.buyer, e.buyer) ?? {},
    notifyParty: party(input.notifyParty, e.notifyParty),
    ...(e.transport || e.containers !== undefined ? { transport: { ...input.transport, ...said(e.transport), ...(e.containers !== undefined ? { containers: e.containers.split(/[,\n]/).map(clean).filter(Boolean) } : {}) } } : {}),
    ...(e.paymentTerms !== undefined ? { delivery: { ...input.delivery, paymentTerms: clean(e.paymentTerms) || null } } : {}),
    ...(e.extraLines ? { extraLines: e.extraLines.map((l) => ({ label: clean(l.label).slice(0, 60), value: clean(l.value) })).filter((l) => l.label && l.value).slice(0, MAX_EXTRA_LINES) } : {}),
    ...(e.notes !== undefined ? { notes: e.notes.trim().slice(0, 4000) || null } : {}),
  };
}

export const hasEdits = (e: DocumentEdits): boolean => Object.values(e).some((v) => (v && typeof v === "object" ? Object.values(v).some((x) => x !== undefined) : v !== undefined));
