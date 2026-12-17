"use client";

import { useEffect } from "react";
import { registerScreenWords, translateScreenText } from "@/lib/i18n/screen-text";

/**
 * Screens that still hold fixed English wording show it in the viewer's language: only whole labels that have an approved
 * translation are replaced, only on screen. Form values, anything typed, and data that is not an approved label stay as they are.
 */
const SKIP = "script,style,textarea,input,code,pre,svg,[contenteditable='true'],[translate='no'],[data-no-translate],option:not([value])";

/** Hint texts that are read from attributes rather than from the page text. */
const ATTRIBUTES = ["placeholder", "title", "aria-label"];
const ATTRIBUTE_SKIP = "[translate='no'],[data-no-translate]";

export function ScreenTextTranslator({ lang }: { lang: string }) {
  useEffect(() => {
    const seen = shownTexts;
    const apply = (node: Node) => {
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
    const applyAttribute = (element: Element, name: string) => {
      if (element.closest(ATTRIBUTE_SKIP)) return;
      const current = element.getAttribute(name);
      const known = shownAttributes.get(element)?.[name];
      const source = known && known.shown === current ? known.source : current;
      if (!source?.trim()) return;
      const next = translateScreenText(lang, source);
      if (next !== source) {
        shownAttributes.set(element, { ...shownAttributes.get(element), [name]: { source, shown: next } });
      } else {
        const prev = shownAttributes.get(element);
        if (prev && name in prev) delete prev[name];
      }
      if (next !== current) element.setAttribute(name, next);
    };
    const applyAttributes = (element: Element) => ATTRIBUTES.forEach((name) => applyAttribute(element, name));
    const walk = (root: Node) => {
      if (root.nodeType === Node.TEXT_NODE) return apply(root);
      if (root instanceof Element) {
        applyAttributes(root);
        root.querySelectorAll("[placeholder],[title],[aria-label]").forEach(applyAttributes);
      }
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) apply(node);
    };
    const observer = new MutationObserver((changes) => {
      for (const change of changes) {
        if (change.type === "attributes" && change.target instanceof Element && change.attributeName) {
          applyAttribute(change.target, change.attributeName);
        } else if (change.type === "characterData") {
          apply(change.target);
        } else {
          change.addedNodes.forEach(walk);
        }
      }
    });
    let left = false;
    const options: MutationObserverInit = {
      childList: true,
      characterData: true,
      subtree: true,
      attributes: true,
      attributeFilter: ATTRIBUTES,
    };
    // after hydration has settled
    const start = window.setTimeout(() => {
      walk(document.body);
      observer.observe(document.body, options);
      if (lang === "en") return;
      void import("@/lib/i18n/screen-words-extra").then(({ SCREEN_WORDS_EXTRA }) => {
        registerScreenWords(SCREEN_WORDS_EXTRA);
        if (!left) walk(document.body);
      });
    }, 300);
    return () => {
      left = true;
      window.clearTimeout(start);
      observer.disconnect();
    };
  }, [lang]);
  return null;
}

/** What each translated node said before, so a language change starts again from the original wording. */
const shownTexts = new WeakMap<Node, { source: string; shown: string }>();
const shownAttributes = new WeakMap<Element, Record<string, { source: string; shown: string }>>();
