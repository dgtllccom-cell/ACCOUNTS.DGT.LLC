"use client";

import { useEffect } from "react";

/**
 * Email / username / password fields are ALWAYS English (Latin), left-to-right — whatever
 * language the screen is in (owner rule 2026-12-29). The guard
 *  1. pins lang="en" dir="ltr" on those inputs, and
 *  2. blocks typing/pasting non-Latin characters (Urdu/Arabic/Persian/Pashto keyboards) into them.
 * The labels around the field still follow the selected language. Opt out with data-allow-any-script.
 */
const SELECTOR = [
  'input[type="email"]',
  'input[type="password"]',
  'input[autocomplete="username"]',
  'input[autocomplete="email"]',
  'input[autocomplete="current-password"]',
  'input[autocomplete="new-password"]',
  'input[name*="email" i]',
  'input[name*="password" i]',
  'input[name*="username" i]',
  'input[name="user"]',
  'input[id*="email" i]',
  'input[id*="password" i]',
  'input[id*="username" i]',
].join(",");

const NON_LATIN = /[^\u0000-\u024F]/; // anything outside Basic Latin / Latin-1 / Latin Extended

function isGuarded(el: EventTarget | null): el is HTMLInputElement {
  return el instanceof HTMLInputElement && !el.hasAttribute("data-allow-any-script") && el.matches(SELECTOR);
}

function pin(root: ParentNode) {
  root.querySelectorAll?.<HTMLInputElement>(SELECTOR).forEach((el) => {
    if (el.hasAttribute("data-allow-any-script")) return;
    el.setAttribute("lang", "en");
    el.setAttribute("dir", "ltr");
    el.style.direction = "ltr";
    el.style.textAlign = "left";
    el.setAttribute("autocapitalize", "off");
    el.setAttribute("autocorrect", "off");
    el.setAttribute("spellcheck", "false");
  });
}

export function EnglishOnlyFieldsGuard() {
  useEffect(() => {
    if (typeof document === "undefined") return;
    pin(document);
    const observer = new MutationObserver(() => pin(document));
    observer.observe(document.body, { childList: true, subtree: true });

    const onBeforeInput = (e: Event) => {
      const ev = e as InputEvent;
      if (!isGuarded(ev.target)) return;
      if (typeof ev.data === "string" && NON_LATIN.test(ev.data)) ev.preventDefault();
    };
    const onPaste = (e: ClipboardEvent) => {
      if (!isGuarded(e.target)) return;
      const text = e.clipboardData?.getData("text") ?? "";
      if (NON_LATIN.test(text)) e.preventDefault();
    };
    document.addEventListener("beforeinput", onBeforeInput, true);
    document.addEventListener("paste", onPaste, true);
    return () => {
      observer.disconnect();
      document.removeEventListener("beforeinput", onBeforeInput, true);
      document.removeEventListener("paste", onPaste, true);
    };
  }, []);
  return null;
}
