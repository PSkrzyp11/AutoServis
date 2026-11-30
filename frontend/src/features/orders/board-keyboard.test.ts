import type { ClientRect } from "@dnd-kit/core";
import { describe, expect, it } from "vitest";

import { neighbourColumnPosition } from "@/features/orders/board-keyboard";

function rect(left: number, width = 256, top = 100): ClientRect {
  return { left, top, width, height: 400, right: left + width, bottom: top + 400 };
}

const COLUMNS = [rect(600), rect(0), rect(300)];

describe("neighbourColumnPosition", () => {
  it("jumps to the next column on the right", () => {
    expect(neighbourColumnPosition(COLUMNS, rect(8, 240, 140), "next")).toEqual({
      x: 308,
      y: 140,
    });
  });

  it("jumps to the previous column on the left", () => {
    expect(neighbourColumnPosition(COLUMNS, rect(608, 240, 140), "previous")).toEqual({
      x: 308,
      y: 140,
    });
  });

  it("stays when there is no column in that direction", () => {
    expect(neighbourColumnPosition(COLUMNS, rect(608, 240), "next")).toBeNull();
    expect(neighbourColumnPosition(COLUMNS, rect(8, 240), "previous")).toBeNull();
  });
});
