/** Barcode types, their rules and their drawing. The rules are pure; the drawing library loads only when a code is drawn. */

export const BARCODE_TYPES = [
  { id: "code128", name: "Code 128", retail: false, sample: "LOT001-C01" },
  { id: "code39", name: "Code 39", retail: false, sample: "LOT-001" },
  { id: "ean13", name: "EAN-13", retail: true, sample: "" },
  { id: "ean8", name: "EAN-8", retail: true, sample: "" },
  { id: "upca", name: "UPC-A", retail: true, sample: "" },
  { id: "upce", name: "UPC-E", retail: true, sample: "" },
  { id: "itf14", name: "ITF-14", retail: true, sample: "" },
  { id: "gs1-128", name: "GS1-128", retail: true, sample: "" },
  { id: "datamatrix", name: "Data Matrix", retail: false, sample: "LOT001-C01" },
  { id: "pdf417", name: "PDF417", retail: false, sample: "LOT001-C01" },
  { id: "qrcode", name: "QR Code", retail: false, sample: "LOT001-C01" },
] as const;

export type BarcodeTypeId = (typeof BARCODE_TYPES)[number]["id"];
export type BarcodeProblem = "empty" | "digits_only" | "length" | "check_digit" | "characters" | "gs1_format" | "too_long";
export type BarcodeCheck = { ok: true; value: string } | { ok: false; problem: BarcodeProblem; /** the last digit the number should have */ expected?: string; /** digits needed */ digits?: number };

/** GS1 check digit for the digits before it (EAN, UPC, ITF-14). */
export function gs1CheckDigit(body: string): string {
  let sum = 0;
  for (let i = 0; i < body.length; i++) sum += Number(body[body.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  return String((10 - (sum % 10)) % 10);
}

/** A UPC-E number written out as the UPC-A number it stands for (without its check digit). */
export function upcEToUpcABody(eight: string): string {
  const s = eight[0], d = eight.slice(1, 7), last = d[5];
  if ("012".includes(last)) return s + d.slice(0, 2) + last + "0000" + d.slice(2, 5);
  if (last === "3") return s + d.slice(0, 3) + "00000" + d.slice(3, 5);
  if (last === "4") return s + d.slice(0, 4) + "00000" + d[4];
  return s + d.slice(0, 5) + "0000" + last;
}

const LENGTH: Partial<Record<BarcodeTypeId, number>> = { ean13: 13, ean8: 8, upca: 12, upce: 8, itf14: 14 };

/** A wrong number is refused, never corrected silently: a changed digit would be another company's product. */
export function checkBarcode(type: BarcodeTypeId, raw: string): BarcodeCheck {
  const value = raw.trim();
  if (!value) return { ok: false, problem: "empty" };
  const digits = LENGTH[type];
  if (digits) {
    if (!/^\d+$/.test(value)) return { ok: false, problem: "digits_only", digits };
    if (value.length !== digits) {
      const expected = value.length === digits - 1 && type !== "upce" ? gs1CheckDigit(value) : undefined;
      return { ok: false, problem: "length", digits, expected };
    }
    if (type === "upce" && !"01".includes(value[0])) return { ok: false, problem: "characters" };
    const expected = gs1CheckDigit(type === "upce" ? upcEToUpcABody(value) : value.slice(0, -1));
    return expected === value.slice(-1) ? { ok: true, value } : { ok: false, problem: "check_digit", expected };
  }
  if (type === "gs1-128") {
    if (!/^(\(\d{2,4}\)[^()]+)+$/.test(value)) return { ok: false, problem: "gs1_format" };
    const gtin = /\((?:01|02)\)(\d+)/.exec(value)?.[1];
    if (gtin !== undefined && gtin.length !== 14) return { ok: false, problem: "length", digits: 14 };
    if (gtin && gs1CheckDigit(gtin.slice(0, -1)) !== gtin.slice(-1)) return { ok: false, problem: "check_digit", expected: gs1CheckDigit(gtin.slice(0, -1)) };
    return value.length > 80 ? { ok: false, problem: "too_long" } : { ok: true, value };
  }
  if (type === "code39") return !/^[0-9A-Z\-. $/+%]+$/.test(value) ? { ok: false, problem: "characters" } : value.length > 40 ? { ok: false, problem: "too_long" } : { ok: true, value };
  if (type === "code128") return !/^[\x20-\x7e]+$/.test(value) ? { ok: false, problem: "characters" } : value.length > 60 ? { ok: false, problem: "too_long" } : { ok: true, value };
  return value.length > 800 ? { ok: false, problem: "too_long" } : { ok: true, value };
}

export const isSquareCode = (type: BarcodeTypeId) => type === "qrcode" || type === "datamatrix";

/** The finished code as SVG. Rejects when the value breaks the rules of its type. */
export async function drawBarcode(type: BarcodeTypeId, raw: string): Promise<string> {
  const checked = checkBarcode(type, raw);
  if (!checked.ok) throw new Error(`barcode:${checked.problem}`);
  const { toSVG } = await import("bwip-js/browser");
  const withDigits = type === "ean13" || type === "ean8" || type === "upca" || type === "upce";
  // UTF-8 bytes, so Urdu or Arabic text survives in the square codes
  const square = type === "qrcode" || type === "datamatrix" || type === "pdf417";
  const text = square ? Array.from(new TextEncoder().encode(checked.value), (b) => `^${String(b).padStart(3, "0")}`).join("") : checked.value;
  return toSVG({
    bcid: type, text, scale: 2, includetext: withDigits, ...(isSquareCode(type) || type === "pdf417" ? {} : { height: 12 }),
    ...(square ? { parsefnc: false, parse: true } : {}), paddingwidth: isSquareCode(type) ? 4 : withDigits ? 8 : 10, paddingheight: isSquareCode(type) ? 4 : 1,
  } as Parameters<typeof toSVG>[0]);
}
