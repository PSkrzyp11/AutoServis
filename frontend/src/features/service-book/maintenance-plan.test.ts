import { describe, expect, it } from "vitest";

import { fileNameFromDisposition } from "@/features/service-book/download";
import {
  dueDistance,
  needsAttention,
  recordDate,
  recordKey,
  recordMileage,
  sortPlan,
} from "@/features/service-book/maintenance-plan";
import {
  OWN_RECORD,
  planItem,
  WORKSHOP_RECORD,
} from "@/features/service-book/service-book-test-data";

describe("sortPlan", () => {
  it("puts overdue and due soon items first and keeps catalog order otherwise", () => {
    const plan = [
      planItem("OIL_CHANGE", "OK"),
      planItem("TECHNICAL_INSPECTION", "UNKNOWN"),
      planItem("BRAKE_FLUID", "DUE_SOON"),
      planItem("AIR_CONDITIONING", "OVERDUE"),
      planItem("TIMING_BELT", "OK"),
    ];

    expect(sortPlan(plan).map((item) => item.kind)).toEqual([
      "AIR_CONDITIONING",
      "BRAKE_FLUID",
      "OIL_CHANGE",
      "TIMING_BELT",
      "TECHNICAL_INSPECTION",
    ]);
    expect(plan[0]?.kind).toBe("OIL_CHANGE");
  });
});

describe("dueDistance", () => {
  it("counts days and kilometres left, negative when overdue", () => {
    const item = planItem("OIL_CHANGE", "OVERDUE", {
      due_on: "2026-10-26",
      due_mileage_km: 86800,
    });

    expect(dueDistance(item, "2026-12-01", 87400)).toEqual({ days: -36, kilometres: -600 });
    expect(dueDistance(item, "2026-10-20", null)).toEqual({ days: 6, kilometres: null });
  });

  it("returns nothing for items without history", () => {
    expect(dueDistance(planItem("TIMING_BELT", "UNKNOWN"), "2026-12-01", 87400)).toEqual({
      days: null,
      kilometres: null,
    });
  });
});

describe("history records", () => {
  it("reads date, mileage and a stable key from both record kinds", () => {
    expect(recordDate(WORKSHOP_RECORD)).toBe("2026-11-23");
    expect(recordDate(OWN_RECORD)).toBe("2025-10-26");
    expect(recordMileage(WORKSHOP_RECORD)).toBe(87400);
    expect(recordMileage(OWN_RECORD)).toBe(71800);
    expect(recordKey(WORKSHOP_RECORD)).toBe("order-order-1");
    expect(recordKey(OWN_RECORD)).toBe("entry-entry-1");
  });

  it("flags only due soon and overdue items", () => {
    expect(needsAttention(planItem("OIL_CHANGE", "OVERDUE"))).toBe(true);
    expect(needsAttention(planItem("OIL_CHANGE", "DUE_SOON"))).toBe(true);
    expect(needsAttention(planItem("OIL_CHANGE", "OK"))).toBe(false);
    expect(needsAttention(planItem("OIL_CHANGE", "UNKNOWN"))).toBe(false);
  });
});

describe("fileNameFromDisposition", () => {
  it("reads the file name and falls back when missing", () => {
    expect(
      fileNameFromDisposition('attachment; filename="ksiazka-serwisowa-WA58213.pdf"', "x.pdf"),
    ).toBe("ksiazka-serwisowa-WA58213.pdf");
    expect(fileNameFromDisposition("attachment; filename=book.pdf", "x.pdf")).toBe("book.pdf");
    expect(fileNameFromDisposition(null, "x.pdf")).toBe("x.pdf");
  });
});
