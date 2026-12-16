/** Named copies of printed documents, kept in public.public_document_links (server only). Read only. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { TradeDocumentInput } from "./types";

export type DocumentCopy = { name: string; savedAt: string; snapshot: TradeDocumentInput };

export async function listDocumentCopies(sql: any, q: { docNo: string; userId: string; everyone: boolean }): Promise<DocumentCopy[]> {
  const rows: any[] = await sql`
    select snapshot, created_at from public.public_document_links
    where doc_no = ${q.docNo} and coalesce(snapshot->>'copyName', '') <> '' and (${q.everyone}::boolean or created_by = ${q.userId})
    order by created_at desc limit 50`;
  return rows.map((r) => {
    const snapshot = typeof r.snapshot === "string" ? JSON.parse(r.snapshot) : r.snapshot;
    return { name: String(snapshot.copyName), savedAt: new Date(r.created_at).toISOString(), snapshot };
  });
}
