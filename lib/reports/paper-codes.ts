/** QR and barcode of a number as SVG text for a printed paper. The drawing library is loaded only when a paper needs it. */
export async function qrAndBarcode(value: string): Promise<string> {
  if (!value || !/^[\x20-\x7e]+$/.test(value)) return "";
  const { toSVG } = await import("bwip-js/browser");
  const size = (svg: string, w: number, h: number) => svg.replace("<svg ", `<svg width="${w}" height="${h}" preserveAspectRatio="none" `);
  return size(toSVG({ bcid: "qrcode", text: value, scale: 2 }), 74, 74) + size(toSVG({ bcid: "code128", text: value, height: 10, includetext: true, textxalign: "center" }), 150, 54);
}
