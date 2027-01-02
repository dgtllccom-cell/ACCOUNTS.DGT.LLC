import { z } from "zod";
import { apiError } from "@/lib/api/response";
import { requireDgtSession, dgtErrorResponse } from "@/lib/dgt-connect/route-helpers";
import { readAttachment } from "@/lib/dgt-connect/service";

export const dynamic = "force-dynamic";

/** Shown in the chat; anything else is only downloaded. */
const PICTURES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireDgtSession();
  if ("response" in auth) return auth.response;
  try {
    const id = z.string().uuid().safeParse((await ctx.params).id);
    const file = id.success ? await readAttachment(auth.session, id.data) : null;
    const data = file?.dataUrl?.startsWith("data:") ? file.dataUrl.split(";base64,")[1] : undefined;
    if (!file || !data) return apiError("NOT_FOUND", "File not found", 404);
    const picture = PICTURES.has(file.mime);
    return new Response(Buffer.from(data, "base64"), {
      headers: {
        "Content-Type": picture ? file.mime : "application/octet-stream",
        "Content-Disposition": `${picture ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=86400",
      },
    });
  } catch (error) {
    return dgtErrorResponse(error);
  }
}
