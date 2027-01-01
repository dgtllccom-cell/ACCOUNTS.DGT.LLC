import { withoutDocumentQr } from "@/lib/reports/document-link";
import { useState, useEffect } from "react";
import type { FormDesign } from "@/lib/print-templates/form-design";
import type { PrintTemplateStyle } from "@/lib/reports/print-template-style";

type PrintState = {
  isOpen: boolean;
  htmlContent: string;
  title: string;
  /** optional: lets the preview modal re-render the document in another language
   *  / orientation by rebuilding the HTML from source. */
  rebuild?: ((opts: { lang: string; orientation: "portrait" | "landscape"; design?: FormDesign }) => string) | null;
  /** the name this form's design is kept under, when the screen and title do not say it (an invoice opens from many screens) */
  formKey?: string;
  /** rebuild draws the chosen design itself (DGT Office Studio documents) */
  drawsDesign?: boolean;
  /** the text that goes with this paper on WhatsApp or by e-mail (lib/reports/customer-message.ts) */
  message?: (lang: string) => string;
  /** do this as soon as the paper is drawn (the ⋮ menu of a bill): save the PDF, or save it and open WhatsApp */
  start?: "print" | "pdf" | "whatsapp";
  /** a paper other than A4 for a paged document, already turned the way it is printed; scale = size of the text on it */
  sheet?: { w: number; h: number; scale: number };
  lang?: string;
  documentKind?: "invoice";
  templateKey?: string;
  /** the template a report opens with until the user picks another one */
  defaultTemplate?: PrintTemplateStyle;
};

type PrintListener = (state: PrintState) => void;

class PrintStore {
  private state: PrintState = {
    isOpen: false,
    htmlContent: "",
    title: "Print Document",
    rebuild: null,
    lang: "en",
  };
  private listeners: Set<PrintListener> = new Set();

  getState = () => this.state;

  setState = (partialState: Partial<PrintState>) => {
    this.state = { ...this.state, ...partialState };
    this.listeners.forEach((listener) => listener(this.state));
  };

  subscribe = (listener: PrintListener) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  openPrint = (
    htmlContent: string,
    title: string = "Print Document",
    extra?: Pick<PrintState, "rebuild" | "lang" | "documentKind" | "templateKey" | "defaultTemplate" | "formKey" | "drawsDesign" | "message" | "start" | "sheet">,
  ) => {
    // HR papers (salary, payroll, appraisal, employee records) are private: no public code that opens them on a phone
    const privatePaper = String(extra?.templateKey || extra?.formKey || "").startsWith("hr-") || /employee record sheet|salary slip|payroll/i.test(title);
    if (privatePaper) {
      htmlContent = withoutDocumentQr(htmlContent);
      const rebuild = extra?.rebuild;
      if (rebuild) extra = { ...extra, rebuild: (o: Parameters<typeof rebuild>[0]) => withoutDocumentQr(rebuild(o)) } as typeof extra;
    }
    this.setState({
      isOpen: true,
      htmlContent,
      title,
      rebuild: extra?.rebuild ?? null,
      lang: extra?.lang ?? "en",
      documentKind: extra?.documentKind,
      templateKey: extra?.templateKey,
      defaultTemplate: extra?.defaultTemplate,
      formKey: extra?.formKey,
      drawsDesign: extra?.drawsDesign,
      message: extra?.message,
      start: extra?.start,
      sheet: extra?.sheet,
    });
  };

  /** replace the previewed HTML in place (used by the modal's language / orientation switch). */
  updateHtml = (htmlContent: string, lang?: string) => {
    this.setState({ htmlContent, ...(lang ? { lang } : {}) });
  };

  closePrint = () => {
    this.setState({ isOpen: false, htmlContent: "", title: "Print Document", rebuild: null, message: undefined, start: undefined, sheet: undefined });
  };
}

export const printStore = new PrintStore();

export function usePrintStore() {
  const [state, setState] = useState(printStore.getState());

  useEffect(() => {
    return printStore.subscribe(setState);
  }, []);

  return {
    ...state,
    openPrint: printStore.openPrint,
    updateHtml: printStore.updateHtml,
    closePrint: printStore.closePrint,
  };
}
