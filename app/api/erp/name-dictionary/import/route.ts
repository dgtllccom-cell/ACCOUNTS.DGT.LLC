import { NextRequest } from "next/server";
import crypto from "node:crypto";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { auditApiAction } from "@/lib/api/audit";
import { requireErpSession } from "@/lib/auth/session";
import { importNameDictionary } from "@/lib/services/name-dictionary-service";
import { canApproveNames } from "@/lib/name-dictionary/permissions";
import { mapHeaders } from "@/lib/name-dictionary/import";
import { readTableFile } from "@/lib/name-dictionary/read-table";

/**
 * POST multipart/form-data: file (.csv / .xlsx), commit ("1" to write; default = dry run), approveValid ("1": valid rows
 * of a file WITHOUT a status column are approved). Approvers only. Dry run by default; idempotent; never overwrites an
 * approved entry. For an .xlsx the first sheet whose headers carry the required columns is used.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    if (!canApproveNames(session)) return apiError("FORBIDDEN", "Only a dictionary approver can import names.", 403);
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return apiError("FILE_REQUIRED", "Choose a .csv or .xlsx file.", 400);
    if (file.size > 25 * 1024 * 1024) return apiError("FILE_TOO_LARGE", "File is larger than 25 MB.", 400);
    const data = new Uint8Array(await file.arrayBuffer());
    const tables = await readTableFile(file.name, data);
    const table = tables.find((t) => mapHeaders(t.headers).missing.length === 0) ?? tables[0];
    if (!table) return apiError("EMPTY_FILE", "The file has no rows.", 400);
    const commit = form.get("commit") === "1";
    const report = await importNameDictionary({
      fileName: file.name, fileSha256: crypto.createHash("sha256").update(data).digest("hex"),
      headers: table.headers, records: table.records, commit, approveValid: form.get("approveValid") === "1",
      actorId: session.userId
    });
    if (commit) await auditApiAction(request, { action: "name_dictionary.import", entityTable: "name_dictionary_components", entityId: null, after: { file: file.name, counts: report.counts, applied: report.applied } });
    return apiOk({ ...report, sheet: table.sheet ?? null, problems: report.problems.slice(0, 300) });
  } catch (error) {
    return handleApiError(error);
  }
}
