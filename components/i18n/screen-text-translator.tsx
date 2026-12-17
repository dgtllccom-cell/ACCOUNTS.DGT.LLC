"use client";

import { useEffect } from "react";
import { translateScreenText } from "@/lib/i18n/screen-text";

/**
 * Screens that still hold fixed English wording show it in the viewer's language: only whole labels that have an approved
 * translation are replaced, only on screen. Form values, anything typed, and data that is not an approved label stay as they are.
 */
const SKIP = "script,style,textarea,input,code,pre,svg,[contenteditable='true'],[translate='no'],[data-no-translate],option:not([value])";

export function ScreenTextTranslator({ lang }: { lang: string }) {
  useEffect(() => {
    const seen = shownTexts;
    const seenPh = shownPlaceholders;
    const applyText = (node: Node) => {
      if (node.nodeType !== Node.TEXT_NODE) return;
      const current = node.nodeValue ?? "";
      const known = seen.get(node);
      const source = known && known.shown === current ? known.source : current;
      if (!source.trim()) return;
      const next = translateScreenText(lang, source);
      // the ancestor check only where something would actually change: most text stays as it is
      if ((next !== source || next !== current) && node.parentElement?.closest(SKIP)) return;
      if (next !== source) seen.set(node, { source, shown: next });
      else seen.delete(node);
      if (next !== current) node.nodeValue = next;
    };
    const applyPlaceholder = (el: Element) => {
      if (el.closest("[translate='no'],[data-no-translate]")) return;
      const current = el.getAttribute("placeholder") ?? "";
      if (!current.trim()) return;
      const known = seenPh.get(el);
      const source = known && known.shown === current ? known.source : current;
      const next = translateScreenText(lang, source);
      if (next !== source) seenPh.set(el, { source, shown: next });
      else seenPh.delete(el);
      if (next !== current) el.setAttribute("placeholder", next);
    };
    const walk = (root: Node) => {
      if (root.nodeType === Node.TEXT_NODE) return applyText(root);
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) applyText(node);
      if (root instanceof Element) {
        if (root.matches("input[placeholder],textarea[placeholder]")) applyPlaceholder(root);
        root.querySelectorAll("input[placeholder],textarea[placeholder]").forEach(applyPlaceholder);
      }
    };
    const observer = new MutationObserver((changes) => {
      for (const change of changes) {
        if (change.type === "characterData") applyText(change.target);
        else if (change.type === "attributes" && change.target instanceof Element) applyPlaceholder(change.target);
        else change.addedNodes.forEach(walk);
      }
    });
    // after hydration has settled
    const start = window.setTimeout(() => {
      walk(document.body);
      observer.observe(document.body, {
        childList: true,
        characterData: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["placeholder"],
      });
    }, 300);
    return () => {
      window.clearTimeout(start);
      observer.disconnect();
    };
  }, [lang]);
  return null;
}

/** What each translated node said before, so a language change starts again from the original wording. */
const shownTexts = new WeakMap<Node, { source: string; shown: string }>();
const shownPlaceholders = new WeakMap<Element, { source: string; shown: string }>();
