"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Download, FilePlus2, RotateCw, Trash2, Undo2, FileStack } from "lucide-react";
import { PdfToolError, buildPdf, openPdf, type PdfPageRef, type StampPlace } from "@/lib/pdf/pdf-tools";
import type { StudioWordKey } from "@/lib/i18n/office-studio";
import { useStudioWords } from "../use-studio";
import s from "../office-studio.module.css";

import { DemoTopBar, demoGhostBtn } from "@/components/design/demo-kit";
type Item = PdfPageRef & { id: string; name: string; picture: string };
type Stamp = { name: string; bytes: Uint8Array; type: "png" | "jpg" };
const PLACES: ReadonlyArray<[StampPlace, StudioWordKey]> = [["bottom-end", "p_bottom_end"], ["bottom-start", "p_bottom_start"], ["top-end", "p_top_end"], ["top-start", "p_top_start"], ["center", "p_center"]];

export type PageRenderer = (bytes: Uint8Array, onPage: (index: number, picture: string) => void) => Promise<void>;

/** Small pictures of the pages, drawn on this device. */
const drawPages: PageRenderer = async (bytes, onPage) => {
  const pdfjs = await import("pdfjs-dist");
  const port = new Worker(new URL("./pdf-worker.ts", import.meta.url), { type: "module" });
  const worker = new pdfjs.PDFWorker({ port } as unknown as ConstructorParameters<typeof pdfjs.PDFWorker>[0]);
  // pdf.js takes the buffer over, so it gets its own copy
  const task = pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, worker });
  try {
    const doc = await task.promise;
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: 260 / Math.max(base.width, base.height) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport }).promise;
      onPage(n - 1, canvas.toDataURL("image/jpeg", 0.8));
      page.cleanup();
    }
  } finally { await task.destroy(); worker.destroy(); port.terminate(); }
};

function download(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function PdfTool({ renderer = drawPages, onSave = download }: { renderer?: PageRenderer; onSave?: (bytes: Uint8Array, name: string) => void }) {
  const { dir, w } = useStudioWords();
  const files = useRef<Uint8Array[]>([]);
  const serial = useRef(0);
  const [items, setItems] = useState<Item[]>([]);
  const [past, setPast] = useState<Item[][]>([]);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [numbers, setNumbers] = useState(false);
  const [stamp, setStamp] = useState<Stamp | null>(null);
  const [place, setPlace] = useState<StampPlace>("bottom-end");
  const [stampSize, setStampSize] = useState(20);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const change = (next: Item[]) => { setPast((p) => [...p.slice(-19), items]); setItems(next); };

  const add = async (list: FileList | File[] | null) => {
    if (!list?.length) return;
    setBusy(true); setProblems([]);
    for (const file of Array.from(list)) {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const { pages } = await openPdf(bytes);
        const index = files.current.push(bytes) - 1;
        const fresh = Array.from({ length: pages }, (_, page): Item => ({ id: `p${serial.current++}`, file: index, page, turn: 0, name: file.name, picture: "" }));
        setPast([]);
        setItems((old) => [...old, ...fresh]);
        // a page that cannot be drawn can still be moved and saved
        await renderer(bytes, (page, picture) => { if (alive.current) setItems((old) => old.map((x) => (x.file === index && x.page === page ? { ...x, picture } : x))); }).catch(() => undefined);
      } catch (e) {
        const key: StudioWordKey = e instanceof PdfToolError ? `e_${e.problem}` : "e_damaged";
        setProblems((p) => [...p, `${file.name}: ${w(key)}`]);
      }
    }
    if (alive.current) setBusy(false);
  };

  const save = async (only: Item[], name: string) => {
    setBusy(true); setProblems([]);
    try { onSave(await buildPdf(files.current, only, { pageNumbers: numbers, stamp: stamp ? { ...stamp, place, widthPct: stampSize, opacity: 0.9 } : null }), name); }
    catch { setProblems([w("e_save")]); }
    finally { if (alive.current) setBusy(false); }
  };

  const move = (i: number, by: number) => { const next = [...items]; const [x] = next.splice(i, 1); next.splice(i + by, 0, x); change(next); };
  const toggle = (id: string) => setChosen((c) => { const n = new Set(c); if (!n.delete(id)) n.add(id); return n; });
  const picked = items.filter((x) => chosen.has(x.id));
  const pick = <label className={`${s.b} ${items.length ? "" : s.main}`}><FilePlus2 aria-hidden="true" />{w("choose_pdf")}<input className={s.file} type="file" accept="application/pdf,.pdf" multiple onChange={(e) => { void add(e.target.files ? Array.from(e.target.files) : null); e.target.value = ""; }} /></label>;

  return (
    <div className={s.root} dir={dir}>
      <DemoTopBar icon={<FileStack />} title={w("pdf")}>
        {!!items.length && <>{pick}
          <button type="button" className={demoGhostBtn} disabled={!past.length || busy} onClick={() => { setItems(past[past.length - 1]); setPast(past.slice(0, -1)); }}><Undo2 aria-hidden="true" />{w("undo")}</button>
          <button type="button" className={demoGhostBtn} disabled={busy} onClick={() => { files.current = []; setItems([]); setPast([]); setChosen(new Set()); setProblems([]); }}>{w("start_again")}</button></>}
      </DemoTopBar>
      <div role="alert" hidden={!problems.length}>{problems.map((p, i) => <p key={i} className={s.warn}>{p}</p>)}</div>
      {!items.length ? (
        <div className={s.drop} data-over={over} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void add(Array.from(e.dataTransfer.files)); }}>
          {pick}<p className={s.quiet}>{busy ? w("working") : w("drop_pdf")}</p>
        </div>
      ) : (
        <>
          <div className={s.panel}>
            <div className={s.seg} style={{ alignItems: "end" }}>
              <label className={s.ck}><input type="checkbox" checked={numbers} onChange={(e) => setNumbers(e.target.checked)} />{w("add_numbers")}</label>
              <label className={s.b}>{stamp ? stamp.name : w("add_stamp")}<input className={s.file} type="file" accept="image/png,image/jpeg" onChange={async (e) => {
                const f = e.target.files?.[0]; e.target.value = "";
                if (!f) return;
                const bytes = new Uint8Array(await f.arrayBuffer());
                const type = bytes[0] === 0x89 && bytes[1] === 0x50 ? "png" : bytes[0] === 0xff && bytes[1] === 0xd8 ? "jpg" : null;
                if (type) setStamp({ name: f.name, bytes, type });
              }} /></label>
              {stamp && <><label className={s.f}>{w("stamp_place")}<select value={place} onChange={(e) => setPlace(e.target.value as StampPlace)}>{PLACES.map(([id, word]) => <option key={id} value={id}>{w(word)}</option>)}</select></label>
                <label className={s.f}>{w("stamp_size")}<input type="range" min={5} max={60} value={stampSize} onChange={(e) => setStampSize(Number(e.target.value))} /></label>
                <button type="button" className={s.b} onClick={() => setStamp(null)}><Trash2 aria-hidden="true" />{w("remove")}</button></>}
            </div>
            <div className={s.seg}>
              <button type="button" className={`${s.b} ${s.main}`} disabled={busy} onClick={() => save(items, "document.pdf")}><Download aria-hidden="true" />{busy ? w("working") : `${w("save_all")} (${items.length})`}</button>
              <button type="button" className={s.b} disabled={busy || !picked.length} onClick={() => save(picked, "pages.pdf")}><Download aria-hidden="true" />{w("save_selected")} ({picked.length})</button>
            </div>
          </div>
          <ol className={s.pages}>
            {items.map((x, i) => (
              <li key={x.id} className={s.page} data-on={chosen.has(x.id)}>
                <label className={s.pt}><span className={s.ck}><input type="checkbox" checked={chosen.has(x.id)} onChange={() => toggle(x.id)} aria-label={`${w("select")} ${i + 1}`} /><strong>{i + 1}</strong></span><span className={s.quiet} dir="ltr" title={x.name} style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 13 }}>{x.name}</span></label>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <div className={s.thumb}>{x.picture ? <img src={x.picture} alt="" style={{ transform: `rotate(${x.turn}deg)` }} /> : <span className={s.quiet}>{x.page + 1}</span>}</div>
                <div className={s.pt}>
                  <button type="button" className={s.ib} disabled={i === 0} aria-label={`${w("earlier")} ${i + 1}`} title={w("earlier")} onClick={() => move(i, -1)}>{dir === "rtl" ? <ArrowRight aria-hidden="true" /> : <ArrowLeft aria-hidden="true" />}</button>
                  <button type="button" className={s.ib} aria-label={`${w("turn")} ${i + 1}`} title={w("turn")} onClick={() => change(items.map((y) => (y.id === x.id ? { ...y, turn: (y.turn + 90) % 360 } : y)))}><RotateCw aria-hidden="true" /></button>
                  <button type="button" className={s.ib} aria-label={`${w("remove")} ${i + 1}`} title={w("remove")} onClick={() => change(items.filter((y) => y.id !== x.id))}><Trash2 aria-hidden="true" /></button>
                  <button type="button" className={s.ib} disabled={i === items.length - 1} aria-label={`${w("later")} ${i + 1}`} title={w("later")} onClick={() => move(i, 1)}>{dir === "rtl" ? <ArrowLeft aria-hidden="true" /> : <ArrowRight aria-hidden="true" />}</button>
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
