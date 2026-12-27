import React, { useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useHistoryLayer } from "@/lib/hooks/use-history-layer";

function Layers() {
  const [win, setWin] = useState(false);
  const [panel, setPanel] = useState(false);
  useHistoryLayer("wh", win, () => setWin(false), "W1");
  useHistoryLayer("panel", panel, () => setPanel(false), "in");
  return (
    <div>
      <button onClick={() => setWin(true)}>open window</button>
      {win ? <div data-testid="win"><button onClick={() => setPanel(true)}>open panel</button><button onClick={() => setWin(false)}>close window</button></div> : null}
      {panel ? <div data-testid="panel"><button onClick={() => setPanel(false)}>close panel</button></div> : null}
    </div>
  );
}

describe("useHistoryLayer — Back steps back one level at a time", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React);
    window.history.replaceState(null, "", "/dashboard/stock/warehouse-account-register");
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  const browserBack = async () => {
    await act(async () => {
      window.history.back();
      await new Promise((r) => setTimeout(r, 30));
    });
  };

  it("browser Back closes the panel, then the window; URL params follow", async () => {
    render(<Layers />);
    fireEvent.click(screen.getByText("open window"));
    expect(window.location.search).toBe("?wh=W1");
    fireEvent.click(screen.getByText("open panel"));
    expect(window.location.search).toBe("?wh=W1&panel=in");
    await browserBack();
    expect(screen.queryByTestId("panel")).toBeNull();
    expect(screen.getByTestId("win")).toBeTruthy();
    expect(window.location.search).toBe("?wh=W1");
    await browserBack();
    expect(screen.queryByTestId("win")).toBeNull();
    expect(window.location.search).toBe("");
  });

  it("closing from the UI also removes the history step (no dead Back)", async () => {
    render(<Layers />);
    fireEvent.click(screen.getByText("open window"));
    fireEvent.click(screen.getByText("open panel"));
    await act(async () => { fireEvent.click(screen.getByText("close panel")); await new Promise((r) => setTimeout(r, 30)); });
    expect(window.location.search).toBe("?wh=W1");
    expect(screen.getByTestId("win")).toBeTruthy();
    await browserBack();
    expect(screen.queryByTestId("win")).toBeNull();
  });
});
