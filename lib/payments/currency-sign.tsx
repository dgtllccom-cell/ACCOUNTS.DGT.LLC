import React from "react";

/** The short sign written before an amount in the payments table (owner, 31-Dec-2026): $ for the dollar, the D sign for the dirham; every other currency keeps its code. */
const DIRHAM = ["M5 1h5c5 0 8 2.7 8 7s-3 7-8 7H5z", "M1 6.2h18M1 9.8h18"] as const;

export function CurrencySign({ code }: { code: string }) {
  const c = code.toUpperCase();
  if (c === "USD") return <>$</>;
  if (c !== "AED") return <>{c}</>;
  return <svg role="img" aria-label="AED" width="12" height="10" viewBox="0 0 20 16" fill="none" stroke="currentColor" strokeWidth="1.9" style={{ display: "inline-block", verticalAlign: "baseline" }}>{DIRHAM.map((d) => <path key={d} d={d} />)}</svg>;
}

export function currencySignHtml(code: string): string {
  const c = code.toUpperCase().replace(/[^A-Z]/g, "");
  if (c === "USD") return "$";
  if (c !== "AED") return c;
  return `<svg role="img" aria-label="AED" width="9" height="8" viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="1.9">${DIRHAM.map((d) => `<path d="${d}"/>`).join("")}</svg>`;
}
