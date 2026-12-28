import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { FixedRows, rowsHeight } from "@/components/design/fixed-rows";

describe("only the rows of a table scroll", () => {
  it("gives the rows what is left on the screen, or most of it when the table starts low", () => {
    expect(rowsHeight(1000, 600, 60)).toBe(340);
    expect(rowsHeight(1000, 950, 60)).toBe(700);
  });
  it("sets the height on a computer and leaves a phone alone", () => {
    const { container } = render(<div><FixedRows><table><thead><tr><th>Bill</th></tr></thead></table></FixedRows></div>);
    const box = container.querySelector("[data-fixed-rows]") as HTMLElement;
    Object.assign(window, { innerWidth: 1400, innerHeight: 900 }); fireEvent(window, new Event("resize"));
    expect(box.style.getPropertyValue("--rows-h")).toBe("872px");
    Object.assign(window, { innerWidth: 400 }); fireEvent(window, new Event("resize"));
    expect(box.style.getPropertyValue("--rows-h")).toBe("");
  });
});
