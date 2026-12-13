"use client";

import { useEffect } from "react";

/**
 * Number inputs and the page language.
 *
 * Chrome parses `<input type="number">` with the locale of the nearest `lang` attribute. When the ERP runs in
 * Urdu / Arabic / Persian / Pashto (`<html lang="ur|ar|fa|ps">`), "." is not that locale's decimal separator, so
 * typing "3." makes the input report an empty value and the field clears (owner report 2026-12-13: exchange rate
 * "3.6750" could not be typed in Urdu; English worked).
 *
 * Numbers in this ERP are always entered with Latin digits and "." — so every number input is pinned to
 * `lang="en"` (labels around it stay in the user's language). An input that sets its own `lang` is left alone.
 */
function pin(root: ParentNode) {
  root.querySelectorAll?.('input[type="number"]:not([lang])').forEach((el) => el.setAttribute("lang", "en"));
}

export function NumericInputLocaleGuard() {
  useEffect(() => {
    if (typeof document === "undefined") return;
    pin(document);
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === "attributes") {
          const el = m.target as Element;
          if (el.tagName === "INPUT" && el.getAttribute("type") === "number" && !el.hasAttribute("lang")) el.setAttribute("lang", "en");
          continue;
        }
        m.addedNodes.forEach((node) => {
          if (node.nodeType !== 1) return;
          const el = node as Element;
          if (el.tagName === "INPUT") {
            if (el.getAttribute("type") === "number" && !el.hasAttribute("lang")) el.setAttribute("lang", "en");
          } else {
            pin(el);
          }
        });
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["type", "lang"] });
    return () => observer.disconnect();
  }, []);
  return null;
}
