"use client";

import dynamic from "next/dynamic";

/** The PDF tool works only in the browser; keeping it out of the server bundle also keeps pdf.js and its worker out of it. */
export const PdfToolLoader = dynamic(() => import("./pdf-tool").then((m) => m.PdfTool), { ssr: false });
