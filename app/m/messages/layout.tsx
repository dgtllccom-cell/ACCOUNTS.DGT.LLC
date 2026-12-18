import type { Metadata, Viewport } from "next";
import { getRequestLanguage } from "@/lib/i18n/server";
import { t } from "@/lib/i18n/ui";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getRequestLanguage();
  const title = t(lang, "mm.title");
  return {
    title: `DGT ${title}`,
    manifest: "/m/messages/manifest.webmanifest",
    appleWebApp: { capable: true, title, statusBarStyle: "black-translucent" },
    icons: { apple: "/app/icon-180.png" },
  };
}

export const viewport: Viewport = {
  themeColor: "#0a1f45",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function MobileMessagesLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-[100dvh] bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">{children}</div>;
}
