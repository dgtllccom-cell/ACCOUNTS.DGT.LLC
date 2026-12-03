/** The picker returns one available row per lot + canonical source place. Never infer a place from a bare ID. */
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const text = (v: unknown) => typeof v === "string" ? v.trim() : "";
const isUuid = (v: unknown): v is string => typeof v === "string" && uuid.test(v);
type Fields = Record<string, unknown>;
export type ManagedLotPlace = { lotId: string; warehouseId: string | null; rack: string; label: string };
const legacySources = new Set(["warehouse", "local", "in_transit", "booking", "endorse", "journal"]);

export function indicatesManagedLot(line: Fields | null | undefined) {
  if (!line) return false;
  const sources = [text(line.saleSource), text(line.stockSource)].map(s => s.toLowerCase());
  return Boolean(text(line.managedLotId) || sources.includes("lot") || text(line.selectedLotId).includes("|")
    || (text(line.lotId) && !sources.some(s => legacySources.has(s))));
}

export function managedLotPlace(line: Fields | null | undefined): ManagedLotPlace | null {
  if (!line) return null;
  const id = line.managedLotId;
  const w = line.managedWarehouseId;
  const legacyId = text(line.lotId);
  if (!isUuid(id) || (legacyId && legacyId !== id) || !(w === "" || w === null || isUuid(w)) ||
      typeof line.managedRack !== "string" || typeof line.managedLabel !== "string") return null;
  // Some old callers store an empty string for a legitimately warehouse-less place. An absent key is not that place.
  const place = { lotId: id, warehouseId: w || null, rack: line.managedRack, label: line.managedLabel };
  const selected = text(line.selectedLotId);
  if (selected.includes("|") && selected !== pickerPlaceId(place)) return null;
  return place;
}

export function pickerPlaceId(place: ManagedLotPlace) {
  return [place.lotId, place.warehouseId ?? "-", place.rack, place.label].join("|");
}

export function managedPlaceKey(place: ManagedLotPlace) {
  return JSON.stringify([place.lotId, place.warehouseId, place.rack, place.label]);
}

export function managedFieldsFromPicker(lot: Fields) {
  if (lot.source !== "lot") return null;
  const fields = {
    managedLotId: lot.lotId,
    managedWarehouseId: lot.warehouseId,
    managedRack: lot.rackBin,
    managedLabel: lot.placeLabel,
    selectedLotId: lot.id,
  };
  const place = managedLotPlace(fields);
  if (!place || lot.id !== pickerPlaceId(place)) return null;
  return fields;
}

// Keep this classification aligned with the legacy transfer path without relabeling Journal allocations.
export function isLegacyPhysicalSaleLine(line: Fields | null | undefined) {
  if (!line || indicatesManagedLot(line)) return false;
  const source = text(line.saleSource || line.stockSource).toLowerCase();
  const reference = text(line.stockLotNo || line.lotNo);
  return source !== "journal" && Boolean(reference)
    && (["warehouse", "local", "in_transit"].includes(source) || /^(WH-|LP-|PLR-)/.test(reference));
}

export function hasUnsupportedMixedStock(rows: Fields[], localPosting: boolean) {
  return !localPosting && rows.some(row => managedLotPlace(row)) && rows.some(isLegacyPhysicalSaleLine);
}

const reselectByLanguage = { en: "Reselect the exact stock lot and location before saving.", ur: "محفوظ کرنے سے پہلے اسٹاک کا درست لاٹ اور مقام دوبارہ منتخب کریں۔", ar: "أعد اختيار دفعة المخزون وموقعها المحددين قبل الحفظ.", fa: "پیش از ذخیره، لات دقیق موجودی و محل آن را دوباره انتخاب کنید.", ps: "له خوندي کولو مخکې د زېرمې دقیق لاټ او ځای بیا وټاکئ." };
export function managedLotReselectMessage(language: string) {
  return reselectByLanguage[language as keyof typeof reselectByLanguage] ?? reselectByLanguage.en;
}
