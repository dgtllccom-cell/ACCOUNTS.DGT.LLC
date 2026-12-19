/**
 * Red fields for every form of the ERP. A message such as "Please fill in: Contract No." names a field by its label; the
 * field with that label is found on the open form, outlined in red with every other required field that is still empty,
 * and brought into view. The red goes away as soon as the field is filled. Only looks are changed, never a value.
 */
const FIELD = "input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]), select, textarea, button[data-empty], [role=combobox]";
const GOOD_NEWS = /success|saved|copied|deleted|created|updated|triggered|کامیاب|محفوظ ہو|محفوظ کر دی|نجاح|تم ا?ل?حفظ|تمت|موفق|ذخیره شد|بریا|خوندي شو/i;
const PROBLEM = /please|required|must|invalid|cannot|could not|fail|error|missing|select|enter|not found|less than|greater|برائے مہربانی|براہ کرم|ضروری|لازمی|غلط|ناکام|خرابی|يرجى|مطلوب|يجب|خطأ|تعذر|فشل|لطفاً|لطفا|الزامی|باید|خطا|ناموفق|مهرباني|اړین|باید|تېروتنه/i;

export const plain = (s: string | null | undefined) => (s ?? "").replace(/[*:\u2066-\u2069\u200e\u200f]/g, " ").replace(/\s+/g, " ").trim().toLowerCase();

export type MessageTone = "error" | "good" | "note";
export const toneOf = (message: string): MessageTone => (GOOD_NEWS.test(message) && !/not |fail|could|can't|نہیں/i.test(message) ? "good" : PROBLEM.test(message) ? "error" : "note");

const visible = (el: Element) => !el.closest("[hidden], [aria-hidden=true]") && (typeof (el as HTMLElement).checkVisibility !== "function" || (el as HTMLElement).checkVisibility());

/** The form being filled: the top-most open window, else the page. */
function formRoot(doc: Document): ParentNode {
  const open = Array.from(doc.querySelectorAll("[role=dialog], [aria-modal=true]")).filter((d) => !d.closest("[data-field-toast]") && visible(d));
  return open[open.length - 1] ?? doc.querySelector("[data-erp-content]") ?? doc.body;
}

export function fieldOf(label: Element): HTMLElement | null {
  const named = label instanceof HTMLLabelElement ? label.control ?? (label.htmlFor ? label.ownerDocument.getElementById(label.htmlFor) : null) : null;
  if (named instanceof HTMLElement && named.matches(FIELD)) return named;
  let box: Element | null = label;
  for (let up = 0; up < 3 && box; up += 1, box = box.parentElement) {
    // two labels in one box: the field can no longer be told apart
    if (up > 0 && box.querySelectorAll("label").length > 1) return null;
    const found = box.querySelector<HTMLElement>(FIELD);
    if (found) return found;
  }
  return null;
}

const valueOf = (el: HTMLElement) => (el.hasAttribute("data-empty") ? el.textContent ?? "" : "value" in el ? String((el as HTMLInputElement).value) : el.textContent ?? "");
export function isEmptyField(el: HTMLElement): boolean {
  if (el.hasAttribute("data-empty")) return el.getAttribute("data-empty") === "true";
  if (el.hasAttribute("data-placeholder")) return true;
  if (!("value" in el)) return !el.textContent?.trim();
  const v = valueOf(el).trim();
  return v === "" || ((el as HTMLInputElement).type === "number" && Number(v) === 0);
}

const marked = new Map<HTMLElement, { value: string; label: Element | null }>();
export function unmark(el: HTMLElement) {
  const m = marked.get(el);
  el.removeAttribute("data-field-error"); m?.label?.removeAttribute("data-field-error-label");
  marked.delete(el);
}
function mark(el: HTMLElement, label: Element | null) {
  el.setAttribute("data-field-error", ""); label?.setAttribute("data-field-error-label", "");
  marked.set(el, { value: valueOf(el), label });
}
/** Takes the red off every field that was changed since, or is no longer on the page. */
export function recheckFields() {
  for (const [el, m] of [...marked]) if (!el.isConnected || valueOf(el) !== m.value) unmark(el);
}
export function clearFieldErrors() { for (const el of [...marked.keys()]) unmark(el); }

const FILL_IN = /required|please (select|fill|enter|choose|add)|missing|ضروری|لازمی|منتخب کریں|درج کریں|بھریں|مطلوب|يرجى|الزامی|انتخاب کنید|وارد کنید|اړین|وټاکئ|ولیکئ/i;
function show(field: HTMLElement) {
  field.scrollIntoView?.({ block: "center", behavior: "smooth" });
  field.focus?.({ preventScroll: true });
  return field;
}

/** Marks the field a message is about. Returns it, or null when the message names no field of the open form. */
export function markFieldsFor(message: string, doc: Document = document): HTMLElement | null {
  const text = plain(message);
  if (!text || toneOf(message) !== "error") return null;
  const root = formRoot(doc);
  const labels = Array.from(root.querySelectorAll("label, [data-field-label]")).filter(visible);
  const hits = labels
    .map((label) => ({ label, words: plain(label.childNodes.length && label.querySelector(FIELD) ? Array.from(label.childNodes).filter((n) => !(n instanceof Element && (n.matches(FIELD) || n.querySelector(FIELD)))).map((n) => n.textContent).join(" ") : label.textContent) }))
    .filter((x) => x.words.length >= 3 && ` ${text.replace(/[.,;،۔]/g, " ")} `.includes(` ${x.words.replace(/[.,;،۔]/g, " ").trim()} `))
    .sort((a, b) => b.words.length - a.words.length);
  clearFieldErrors();
  for (const { label } of hits) {
    const field = fieldOf(label);
    if (!field || (field as HTMLInputElement).disabled) continue;
    mark(field, label);
    // everything else that must be filled in and is still empty, in the same form
    const form = field.closest("form, fieldset, aside, [role=dialog]") ?? field.closest("section") ?? root;
    for (const other of Array.from(form.querySelectorAll("label")).filter(visible)) {
      if (!/\*/.test(other.textContent ?? "")) continue;
      const f = fieldOf(other);
      if (f && !marked.has(f) && !(f as HTMLInputElement).disabled && isEmptyField(f)) mark(f, other);
    }
    return show(field);
  }
  // the message words the field differently from its label: show what is still empty in the form being saved
  if (!FILL_IN.test(message)) return null;
  const group = "form, fieldset, aside, [role=dialog]";
  const active = doc.activeElement?.closest(group);
  const empty = labels.filter((l) => /\*/.test(l.textContent ?? "")).flatMap((label) => { const f = fieldOf(label); return f && !(f as HTMLInputElement).disabled && isEmptyField(f) ? [{ f, label }] : []; });
  const first = active && empty.some((x) => active.contains(x.f)) ? active : empty[0]?.f.closest(group);
  const here = empty.filter((x) => !first || first.contains(x.f));
  here.forEach((x) => mark(x.f, x.label));
  return here[0] ? show(here[0].f) : null;
}

/** A field the browser itself refused (required, wrong e-mail, too small...). */
export function markInvalid(el: HTMLElement) {
  mark(el, (el as HTMLInputElement).labels?.[0] ?? null);
}
