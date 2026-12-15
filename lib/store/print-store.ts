import { useState, useEffect } from "react";
import type { PrintTemplateStyle } from "@/lib/reports/print-template-style";

type PrintState = {
  isOpen: boolean;
  htmlContent: string;
  title: string;
  /** optional: lets the preview modal re-render the document in another language
   *  / orientation by rebuilding the HTML from source. */
  rebuild?: ((opts: { lang: string; orientation: "portrait" | "landscape" }) => string) | null;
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
    extra?: Pick<PrintState, "rebuild" | "lang" | "documentKind" | "templateKey" | "defaultTemplate">,
  ) => {
    this.setState({
      isOpen: true,
      htmlContent,
      title,
      rebuild: extra?.rebuild ?? null,
      lang: extra?.lang ?? "en",
      documentKind: extra?.documentKind,
      templateKey: extra?.templateKey,
      defaultTemplate: extra?.defaultTemplate,
    });
  };

  /** replace the previewed HTML in place (used by the modal's language / orientation switch). */
  updateHtml = (htmlContent: string, lang?: string) => {
    this.setState({ htmlContent, ...(lang ? { lang } : {}) });
  };

  closePrint = () => {
    this.setState({ isOpen: false, htmlContent: "", title: "Print Document", rebuild: null });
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
