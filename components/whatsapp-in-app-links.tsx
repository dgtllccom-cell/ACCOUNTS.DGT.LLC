"use client";

import { useEffect } from "react";
import { IN_APP_WHATSAPP, parsePhoneLink, parseWhatsAppLink, saveHandover, type WhatsAppHandover } from "@/lib/whatsapp/in-app-chat";

/** Mounted once in the dashboard: every WhatsApp link, and on a computer every phone number, opens the ERP's own WhatsApp. */
export function WhatsAppInAppLinks() {
  useEffect(() => {
    const nativeOpen = window.open;
    const openInside = (x: WhatsAppHandover) => (saveHandover(x) ? nativeOpen.call(window, IN_APP_WHATSAPP, "erp-whatsapp") : null);

    // Buttons all over the ERP call window.open(<WhatsApp link>)
    const patched: typeof window.open = (url, target, features) => {
      const x = parseWhatsAppLink(url);
      return (x && openInside(x)) || nativeOpen.call(window, url, target, features);
    };
    window.open = patched;

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (!a || a.hasAttribute("data-whatsapp-outside")) return;
      const href = a.getAttribute("href");
      // a phone in the hand can really dial; a computer cannot
      const canDial = window.matchMedia?.("(pointer: coarse)").matches ?? false;
      const x = parseWhatsAppLink(href) ?? (canDial ? null : parsePhoneLink(href));
      if (x && openInside(x)) e.preventDefault();
    };
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      if (window.open === patched) window.open = nativeOpen;
    };
  }, []);
  return null;
}
