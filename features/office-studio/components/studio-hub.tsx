"use client";

import Link from "next/link";
import { Barcode, FileStack, FolderOpen, LayoutTemplate, ScanText } from "lucide-react";
import { useStudioWords } from "../use-studio";
import s from "../office-studio.module.css";

const TOOLS = [
  { href: "/dashboard/office-studio/templates", name: "templates", text: "templates_d", icon: LayoutTemplate },
  { href: "/dashboard/office-studio/pdf", name: "pdf", text: "pdf_d", icon: FileStack },
  { href: "/dashboard/office-studio/labels", name: "labels", text: "labels_d", icon: Barcode },
  { href: "/dashboard/document-intelligence", name: "scan", text: "scan_d", icon: ScanText },
  { href: "/dashboard/documents", name: "documents", text: "documents_d", icon: FolderOpen },
] as const;

export function StudioHub() {
  const { dir, w } = useStudioWords();
  return (
    <div className={s.root} dir={dir}>
      <div><h1>{w("hub_title")}</h1><p className={s.quiet}>{w("hub_intro")}</p></div>
      <div className={s.hub}>
        {TOOLS.map(({ href, name, text, icon: Icon }) => <Link key={href} href={href} className={s.tool}><Icon aria-hidden="true" /><strong>{w(name)}</strong><span className={s.quiet}>{w(text)}</span><span className={s.go}>{w("open")}</span></Link>)}
      </div>
    </div>
  );
}
