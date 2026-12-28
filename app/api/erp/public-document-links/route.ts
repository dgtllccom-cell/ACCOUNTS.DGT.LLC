/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * GET /api/erp/public-document-links?docNo=  — the saved copies of one document (own copies; a Super Admin sees everyone's).
 * POST with `copy: true` keeps a named copy: the same row, revoked from the start, so it is never readable without a login.
 *
 * POST /api/erp/public-document-links
 *
 * Saves a snapshot of ONE invoice the signed-in user is printing and returns a
 * public link to it. The link carries a random 192-bit token (no login needed to
 * open it). The snapshot is exactly what was printed, so the public page shows
 * the same document. Revoke a link by setting revoked_at on its row.
 */

import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { requireErpSession } from "@/lib/auth/session";
import { withLocalPg } from "@/lib/db/local-postgres";
import { rethrowIfNextControlFlow } from "@/lib/api/response";
import { listDocumentCopies } from "@/lib/reports/trade-documents/document-copies";
import { PAPER_TEMPLATE } from "@/lib/reports/document-link";
import { publicOriginFor } from "@/lib/reports/public-origin";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 4 * 1024 * 1024;

export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const docNo = (request.nextUrl.searchParams.get("docNo") || "").trim().slice(0, 120);
    if (!docNo) return NextResponse.json({ ok: false, error: "Missing document number" }, { status: 400 });
    const copies = await withLocalPg((sql) => listDocumentCopies(sql, { docNo, userId: session.userId, everyone: session.isSuperAdmin === true }));
    if (!copies) return NextResponse.json({ ok: false, error: "Database unavailable" }, { status: 503 });
    return NextResponse.json({ ok: true, data: { copies } }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    rethrowIfNextControlFlow(error);
    return NextResponse.json({ ok: false, error: "Could not read the saved copies" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) {
      return NextResponse.json({ ok: false, error: "Document is too large to publish" }, { status: 413 });
    }

    let body: any;
    try {
      body = JSON.parse(raw);
    } catch {
      return NextResponse.json({ ok: false, error: "Invalid request body" }, { status: 400 });
    }

    // a whole paper (report, statement, slip) whose code is its own link
    if (body?.paper && typeof body.paper === "object") {
      const html = body.paper.html, title = String(body.paper.title || "").slice(0, 200), again = typeof body.paper.token === "string" && /^[A-Za-z0-9_-]{32}$/.test(body.paper.token) ? body.paper.token : null;
      if (typeof html !== "string" || html.length < 200) return NextResponse.json({ ok: false, error: "Missing document" }, { status: 400 });
      const flags = JSON.stringify({ draft: body.paper.used !== true }), paper = JSON.stringify({ html, title });
      const saved = await withLocalPg(async (sql) => {
        // looking again at a paper that was not printed or sent yet uses its row again; once used, a paper is never changed
        const kept = again ? await sql`update public.public_document_links set snapshot = ${paper}::text::jsonb, flags = ${flags}::text::jsonb where token = ${again} and template_id = ${PAPER_TEMPLATE} and created_by = ${session.userId ?? null} and flags->>'draft' = 'true' and revoked_at is null returning token` : [];
        if (kept[0]) return String(kept[0].token);
        const token = randomBytes(24).toString("base64url");
        await sql`insert into public.public_document_links (token, document_type, doc_no, template_id, flags, snapshot, created_by)
          values (${token}, 'paper', ${title.slice(0, 120)}, ${PAPER_TEMPLATE}, ${flags}::text::jsonb, ${paper}::text::jsonb, ${session.userId ?? null})`;
        return token;
      });
      if (!saved) return NextResponse.json({ ok: false, error: "Database unavailable" }, { status: 503 });
      return NextResponse.json({ ok: true, data: { token: saved, url: `${publicOriginFor(request)}/i/${saved}` } }, { status: 201 });
    }

    const snapshot = body?.snapshot;
    if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
      return NextResponse.json({ ok: false, error: "Missing document" }, { status: 400 });
    }

    const templateId = String(body.templateId || "classic").slice(0, 40);
    const colorId = typeof body.colorId === "string" ? body.colorId.slice(0, 20) : null;
    const flags = body.flags && typeof body.flags === "object" && !Array.isArray(body.flags) ? body.flags : {};
    const docNo = String(body.docNo || snapshot.docNo || "").slice(0, 120);
    const docType = String(snapshot.docType || "").slice(0, 60);
    const isCopy = body.copy === true && typeof snapshot.copyName === "string" && snapshot.copyName.trim().length > 0;
    // 24 random bytes -> 32 base64url characters (192 bits). Kept short so the QR code stays version 4.
    const token = randomBytes(24).toString("base64url");

    const saved = await withLocalPg(async (sql) => {
      await sql`
        insert into public.public_document_links
          (token, document_type, doc_no, template_id, color_id, flags, snapshot, created_by, revoked_at)
        values
          (${token}, ${docType}, ${docNo}, ${templateId}, ${colorId},
           ${JSON.stringify(flags)}::jsonb, ${JSON.stringify(snapshot)}::jsonb, ${session.userId ?? null}, ${isCopy ? new Date().toISOString() : null})
      `;
      return true;
    });
    if (!saved) {
      return NextResponse.json({ ok: false, error: "Database unavailable" }, { status: 503 });
    }

    return NextResponse.json(
      { ok: true, data: isCopy ? { saved: true } : { url: `${publicOriginFor(request)}/i/${token}` } },
      { status: 201 },
    );
  } catch (error) {
    rethrowIfNextControlFlow(error);
    return NextResponse.json({ ok: false, error: "Could not create the public link" }, { status: 500 });
  }
}
