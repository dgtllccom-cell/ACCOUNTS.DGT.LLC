import React, { act } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { translateScreenText } from "@/lib/i18n/screen-text";
import { ScreenTextTranslator } from "@/components/i18n/screen-text-translator";

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("fixed English wording follows the chosen language", () => {
  it("translates a label and keeps its punctuation; data stays as entered", () => {
    expect(translateScreenText("fa", "Mail Overview")).toBe("نمای کلی ایمیل");
    expect(translateScreenText("ur", "All Sources (")).toBe("تمام ذرائع (");
    expect(translateScreenText("en", "Mail Overview")).toBe("Mail Overview");
    expect(translateScreenText("fa", "SUN SHINE FOODSTUFF TRADING L.L.C")).toBe("SUN SHINE FOODSTUFF TRADING L.L.C");
    expect(translateScreenText("fa", "AE-001-0007")).toBe("AE-001-0007");
  });

  it("translates date literals cleanly and leaves business names intact", () => {
    expect(translateScreenText("ur", "17 Dec 2026")).toBe("17 دسمبر 2026");
    expect(translateScreenText("ar", "17 DEC 2026")).toBe("17 ديسمبر 2026");
    expect(translateScreenText("fa", "17 Dec 2026, 01:23 PM")).toBe("17 دسامبر 2026, 01:23 ب.ظ");
    expect(translateScreenText("ps", "01 Jan 2026 – 17 Dec 2026")).toBe("01 جنوري 2026 – 17 دسمبر 2026");
    expect(translateScreenText("ur", "SUN SHINE FOODSTUFF TRADING L.L.C")).toBe("SUN SHINE FOODSTUFF TRADING L.L.C");
  });

  it("changes screen text and placeholders only, never form values, and restores English", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("React", React);
    const page = (lang: string) => (<><ScreenTextTranslator lang={lang} /><p data-testid="label">Mail Overview</p><select><option>Active</option></select><input placeholder="Mail Overview" defaultValue="Active" /></>);
    const view = render(page("fa"));
    await act(async () => { vi.advanceTimersByTime(400); });
    expect(screen.getByTestId("label").textContent).toBe("نمای کلی ایمیل");
    expect(screen.getByRole("option").textContent).toBe("Active");
    const inp = view.container.querySelector("input") as HTMLInputElement;
    expect(inp.value).toBe("Active");
    expect(inp.getAttribute("placeholder")).toBe("نمای کلی ایمیل");
    view.rerender(page("en"));
    await act(async () => { vi.advanceTimersByTime(400); });
    expect(screen.getByTestId("label").textContent).toBe("Mail Overview");
    expect(inp.getAttribute("placeholder")).toBe("Mail Overview");
    vi.unstubAllGlobals();
  });
});
