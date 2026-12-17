/** Screen words of DGT Office Studio. The words themselves are in the central dictionary, lib/i18n/ui.ts, under ostudio.* */
import { t } from "@/lib/i18n/ui";
import type { PrintPart } from "@/lib/print-templates/form-design";

export const STUDIO_KEYS = [
  "hub_title", "hub_intro", "templates", "templates_d", "pdf", "pdf_d", "labels", "labels_d", "documents", "documents_d", "scan", "scan_d", "open",
  "document", "direction", "portrait", "landscape", "paper", "custom", "width_mm", "height_mm", "design", "language", "colour", "design_colour",
  "margin", "text_size", "per_sheet", "show", "s_header", "s_logo", "s_stamp", "s_qr", "s_sign", "s_pages", "s_cut", "watermark", "print",
  "save_default", "saved", "save_failed", "layout", "content", "sample_note", "write_own", "show_sample", "sample", "title", "number", "date", "text",
  "terms", "rows", "add_row", "remove_row", "amount", "amount_words", "no_math", "pages", "overflow", "preview", "choose_pdf", "drop_pdf", "turn",
  "earlier", "later", "remove", "select", "save_all", "save_selected", "start_again", "undo", "add_numbers", "add_stamp", "stamp_place", "stamp_size",
  "p_top_start", "p_top_end", "p_bottom_start", "p_bottom_end", "p_center", "e_not_pdf", "e_password", "e_damaged", "e_too_big", "e_save", "working",
  "code_type", "code_value", "goods", "lot", "how_many", "serial", "internal_note", "retail_note", "b_empty", "b_digits_only", "b_length",
  "b_check_digit", "b_expected", "b_characters", "b_gs1_format", "b_too_long", "labels_skipped", "company", "company_note", "co_name", "co_address",
  "co_phone", "co_email", "co_website", "co_tax", "co_logo", "co_stamp", "co_no_logo", "co_no_stamp", "co_clear", "co_example", "co_bad_picture",
  "original", "close", "fixed_form", "keep_form", "share_form", "share_all", "forget_form", "shared", "share_failed",
  "columns", "col_new", "col_add", "col_remove", "col_note", "hidden_design", "page_colour", "settings", "sec_paper", "sec_look", "parts", "parts_note", ...["logo", "contact", "tax_no", "details", "words", "qr", "bank", "terms", "notes", "signatures", "stamp"].map((p) => `part_${p}` as `part_${PrintPart}`),
] as const;

export type StudioWordKey = (typeof STUDIO_KEYS)[number];
export const studioWord = (key: StudioWordKey, lang: string): string => t(lang, `ostudio.${key}`);
