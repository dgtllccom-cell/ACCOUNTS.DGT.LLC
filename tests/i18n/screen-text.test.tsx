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

  it("changes screen text only, never form values, and restores English", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("React", React);
    const page = (lang: string) => (<><ScreenTextTranslator lang={lang} /><p data-testid="label">Mail Overview</p><select><option>Active</option></select><input defaultValue="Active" /></>);
    const view = render(page("fa"));
    await act(async () => { vi.advanceTimersByTime(400); });
    expect(screen.getByTestId("label").textContent).toBe("نمای کلی ایمیل");
    expect(screen.getByRole("option").textContent).toBe("Active");
    expect((view.container.querySelector("input") as HTMLInputElement).value).toBe("Active");
    view.rerender(page("en"));
    await act(async () => { vi.advanceTimersByTime(400); });
    expect(screen.getByTestId("label").textContent).toBe("Mail Overview");
    vi.unstubAllGlobals();
  });
});
