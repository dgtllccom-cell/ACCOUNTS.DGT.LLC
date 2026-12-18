import { NextResponse } from "next/server";
import { t } from "@/lib/i18n/ui";

export const dynamic = "force-static";

/** Install info for the small Messages app (WhatsApp + Email only). */
export function GET() {
  return NextResponse.json(
    {
      id: "/m/messages",
      name: `DGT ${t("en", "mm.title")}`,
      short_name: t("en", "mm.title"),
      start_url: "/m/messages",
      scope: "/m/messages",
      display: "standalone",
      orientation: "portrait",
      background_color: "#0a1f45",
      theme_color: "#0a1f45",
      icons: [
        { src: "/app/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/app/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/app/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}
