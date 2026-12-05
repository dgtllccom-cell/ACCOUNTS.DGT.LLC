import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@/lib/i18n/ui";
import { RoznamchaDateNav, RoznamchaDayStep } from "@/features/roznamcha/components/roznamcha-date-nav";
import { todayIso } from "@/lib/datetime/erp-date";

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Roznamcha date navigation", () => {
  it("Previous / Next day and Today move the selected day", () => {
    const onDay = vi.fn();
    render(<RoznamchaDayStep lang="en" day="2026-12-05" onDay={onDay} />);
    fireEvent.click(screen.getByTestId("roz-prev-day"));
    fireEvent.click(screen.getByTestId("roz-next-day"));
    fireEvent.click(screen.getByTestId("roz-today"));
    expect(onDay.mock.calls.map((c) => c[0])).toEqual(["2026-12-04", "2026-12-06", todayIso()]);
  });

  it("steps across a month and a year boundary correctly", () => {
    const onDay = vi.fn();
    const { rerender } = render(<RoznamchaDayStep lang="en" day="2026-12-01" onDay={onDay} />);
    fireEvent.click(screen.getByTestId("roz-prev-day"));
    rerender(<RoznamchaDayStep lang="en" day="2026-12-31" onDay={onDay} />);
    fireEvent.click(screen.getByTestId("roz-next-day"));
    expect(onDay.mock.calls.map((c) => c[0])).toEqual(["2026-11-30", "2027-01-01"]);
  });

  it("the Cash register control switches between a single Day (calendar) and a From – To range", () => {
    const onMode = vi.fn();
    const props = { lang: "en", day: "2026-12-05", from: "2026-12-01", to: "2026-12-05", onDay: vi.fn(), onRange: vi.fn(), onMode };
    const { rerender } = render(<RoznamchaDateNav {...props} mode="day" />);
    expect(screen.getByTestId("roz-day-step")).toBeTruthy();
    expect(screen.getByTestId("roz-mode-day").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByTestId("roz-mode-range"));
    expect(onMode).toHaveBeenCalledWith("range");
    rerender(<RoznamchaDateNav {...props} mode="range" />);
    expect(screen.queryByTestId("roz-day-step")).toBeNull(); // range shows the From – To picker instead
    expect(screen.getByTestId("roz-mode-range").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByTestId("roz-mode-day"));
    expect(onMode).toHaveBeenLastCalledWith("day");
  });

  it.each(["en", "ur", "ar", "fa", "ps"] as const)("%s: labels are translated, never raw keys", (lang) => {
    render(<RoznamchaDateNav lang={lang} mode="day" day="2026-12-05" from="" to="" onDay={vi.fn()} onRange={vi.fn()} onMode={vi.fn()} />);
    expect(screen.getByTestId("roz-prev-day").getAttribute("title")).toBe(t(lang, "rozdate.prev_day" as any));
    expect(screen.getByTestId("roz-next-day").getAttribute("title")).toBe(t(lang, "rozdate.next_day" as any));
    expect(screen.getByTestId("roz-today").textContent).toBe(t(lang, "roz.today" as any));
    expect(screen.getByTestId("roz-mode-range").textContent).toBe(t(lang, "rozdate.range_mode" as any));
    expect(document.body.textContent).not.toMatch(/rozdate\./);
    if (lang !== "en") expect(t(lang, "rozdate.prev_day" as any)).not.toBe(t("en", "rozdate.prev_day" as any));
  });
});
