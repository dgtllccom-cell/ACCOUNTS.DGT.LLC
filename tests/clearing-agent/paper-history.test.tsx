// @vitest-environment jsdom
import React, { StrictMode, useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { afterClosing, useBackCloses, useDialogFocus, useEscapeCloses } from "@/features/clearing-agent/components/paper-view";

(globalThis as { React?: typeof React }).React = React;
const wait = (ms = 60) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
function Paper({ name, onClose, over }: { name: string; onClose: () => void; over?: boolean }) {
  useBackCloses(onClose); useEscapeCloses(onClose, over ? "" : "[data-over-paper]"); const ref = useDialogFocus<HTMLDivElement>();
  return <div ref={ref} tabIndex={-1} role="dialog" aria-label={name} {...(over ? { "data-over-paper": "" } : {})}><button onClick={onClose}>close {name}</button></div>;
}
/** a register with a paper and, over it, a bill */
function Page({ go }: { go?: () => void }) {
  const [paper, setPaper] = useState(""), [bill, setBill] = useState("");
  return <><button onClick={() => setPaper("one")}>open</button><button onClick={() => setPaper("two")}>other</button><button onClick={() => setBill("bill")}>bill</button><button onClick={() => { setPaper(""); if (go) afterClosing(go); }}>leave</button>
    {paper && <Paper key={paper} name={paper} onClose={() => setPaper("")} />}{bill && <Paper name={bill} over onClose={() => setBill("")} />}</>;
}
const heard = vi.fn(), next = (e: PopStateEvent) => heard(e.state);
const press = async (name: string) => { fireEvent.click(screen.getByText(name)); await wait(); };
const papers = () => screen.queryAllByRole("dialog").map((d) => d.getAttribute("aria-label"));

describe("a paper over a register and the browser's history", () => {
  beforeEach(() => { heard.mockReset(); window.history.pushState({ __NA: true, tree: "page" }, "", `/page-${Math.random()}`); window.addEventListener("popstate", next); });
  afterEach(() => { cleanup(); window.removeEventListener("popstate", next); });
  for (const strict of [false, true]) it(`Back closes the paper and stays on the page, with Next's own keys kept${strict ? " (strict mode)" : ""}`, async () => {
    const at = window.location.href; render(strict ? <StrictMode><Page /></StrictMode> : <Page />);
    await press("open"); expect(window.history.state).toMatchObject({ __NA: true, tree: "page", over: expect.any(String) });
    window.history.back(); await wait();
    expect(papers()).toEqual([]); expect(window.location.href).toBe(at); expect(window.history.state).toEqual({ __NA: true, tree: "page" });
  });
  it("closing with the button leaves no step behind and Next does not hear of it", async () => {
    render(<Page />); await press("open"); await press("close one");
    expect(window.history.state).toEqual({ __NA: true, tree: "page" }); expect(heard).not.toHaveBeenCalled();
  });
  it("one paper in the place of another keeps one step", async () => {
    render(<Page />); await press("open"); const n = window.history.length; await press("other");
    expect(window.history.length).toBe(n); expect(papers()).toEqual(["two"]);
    window.history.back(); await wait(); expect(papers()).toEqual([]); expect(window.history.state.over).toBeUndefined();
  });
  it("Back closes the bill over a paper first, then the paper", async () => {
    render(<Page />); await press("open"); await press("bill");
    window.history.back(); await wait(); expect(papers()).toEqual(["one"]);
    await press("bill"); await press("close bill"); expect(papers()).toEqual(["one"]);
    window.history.back(); await wait(); expect(papers()).toEqual([]);
  });
  it("a paper that closes and goes to another page: the page opens after the step is gone", async () => {
    const at = window.location.href; let from: unknown;
    render(<Page go={() => { from = window.history.state; window.history.pushState({ __NA: true, tree: "next" }, "", "/next"); }} />);
    await press("open"); await press("leave");
    expect(from).toEqual({ __NA: true, tree: "page" }); expect(window.location.pathname).toBe("/next"); expect(heard).not.toHaveBeenCalled();
    window.history.back(); await wait(); expect(window.location.href).toBe(at); expect(window.history.state.over).toBeUndefined();
  });
  it("Escape closes only the top window, and the keyboard comes back to where it was", async () => {
    render(<Page />); screen.getByText("open").focus(); await press("open"); expect(document.activeElement).toBe(screen.getByRole("dialog"));
    await press("bill"); fireEvent.keyDown(document.activeElement!, { key: "Escape" }); await wait(); expect(papers()).toEqual(["one"]);
    const list = document.createElement("div"); list.setAttribute("data-radix-popper-content-wrapper", ""); document.body.append(list);
    fireEvent.keyDown(document.body, { key: "Escape" }); await wait(); expect(papers()).toEqual(["one"]); list.remove();
    fireEvent.keyDown(document.body, { key: "Escape" }); await wait(); expect(papers()).toEqual([]); expect(document.activeElement).toBe(screen.getByText("open"));
  });
});
