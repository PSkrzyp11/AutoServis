import { describe, expect, it } from "vitest";

import {
  canDraftEstimate,
  isSameDraft,
  missingStock,
  newLaborLine,
  newPartLine,
  pricedValidLines,
  sendBlocker,
  toDraftLines,
  toItemsPayload,
  validateDraft,
} from "@/features/estimates/estimate-draft";
import type { Part, StaffEstimate } from "@/lib/api/types";

const PART: Part = {
  id: "part-1",
  sku: "CEWKA-ZAPL",
  name: "Cewka zapłonowa",
  unit: "PIECE",
  unit_price_net: "189.90",
  vat_rate: "23.00",
  quantity: "1.00",
  min_quantity: "2.00",
  is_active: true,
  unit_price_gross: "233.58",
  is_below_minimum: true,
};

const ESTIMATE: StaffEstimate = {
  id: "estimate-1",
  version: 1,
  status: "DRAFT",
  labor_net: "150.00",
  parts_net: "189.90",
  total_net: "339.90",
  total_vat: "78.18",
  total_gross: "418.08",
  created_at: "2026-11-30T10:00:00Z",
  sent_at: null,
  decided_at: null,
  decided_on_behalf: false,
  decision_note: null,
  created_by: null,
  decided_by: null,
  items: [
    {
      id: "item-2",
      position: 2,
      type: "LABOR",
      part_id: null,
      name: "Wymiana cewki",
      quantity: "1.00",
      unit: "HOUR",
      unit_price_net: "150.00",
      vat_rate: "23.00",
      net_amount: "150.00",
      vat_amount: "34.50",
      gross_amount: "184.50",
      stock_quantity: null,
    },
    {
      id: "item-1",
      position: 1,
      type: "PART",
      part_id: "part-1",
      name: "Cewka zapłonowa",
      quantity: "1.00",
      unit: "PIECE",
      unit_price_net: "189.90",
      vat_rate: "23.00",
      net_amount: "189.90",
      vat_amount: "43.68",
      gross_amount: "233.58",
      stock_quantity: "1.00",
    },
  ],
};

describe("estimate draft", () => {
  it("builds editable lines in item order", () => {
    const lines = toDraftLines(ESTIMATE);

    expect(lines.map((line) => line.type)).toEqual(["PART", "LABOR"]);
    expect(lines[0]).toMatchObject({ quantity: "1", unitPriceNet: "189,9", partId: "part-1" });
    expect(lines[1]).toMatchObject({ name: "Wymiana cewki", vatRate: "23" });
  });

  it("detects changes regardless of number formatting", () => {
    const saved = toDraftLines(ESTIMATE);
    const reformatted = saved.map((line) =>
      line.type === "PART" ? { ...line, quantity: "1,00", unitPriceNet: "189.90" } : line,
    );
    const changed = saved.map((line) =>
      line.type === "LABOR" ? { ...line, quantity: "2" } : line,
    );

    expect(isSameDraft(saved, reformatted)).toBe(true);
    expect(isSameDraft(saved, changed)).toBe(false);
  });

  it("sends parts by id and labor with name and VAT", () => {
    const lines = [newPartLine(PART, "a"), { ...newLaborLine("150.00", "b"), name: " Diagnoza " }];

    expect(toItemsPayload(lines)).toEqual({
      items: [
        { type: "PART", part_id: "part-1", quantity: "1.00", unit_price_net: "189.90" },
        {
          type: "LABOR",
          name: "Diagnoza",
          quantity: "1.00",
          unit_price_net: "150.00",
          vat_rate: "23",
        },
      ],
    });
  });

  it("validates labor names, quantities and prices", () => {
    const lines = [
      { ...newLaborLine("150", "labor"), name: "x" },
      { ...newPartLine(PART, "part"), quantity: "0", unitPriceNet: "abc" },
    ];

    expect(validateDraft(lines)).toEqual({
      labor: { name: "laborNameLength" },
      part: { quantity: "invalidQuantity", unitPriceNet: "invalidPrice" },
    });
    expect(pricedValidLines(lines)).toEqual([]);
  });

  it("reports parts missing from stock", () => {
    const line = { ...newPartLine(PART, "part"), quantity: "3" };

    expect(missingStock(line)).toBe("2.00");
    expect(missingStock({ ...line, stockQuantity: "-1.00" })).toBe("3.00");
    expect(missingStock({ ...line, quantity: "1" })).toBeNull();
    expect(missingStock(newLaborLine("150", "labor"))).toBeNull();
  });

  it("allows drafting only before client approval", () => {
    expect(canDraftEstimate("RECEIVED")).toBe(true);
    expect(canDraftEstimate("DIAGNOSIS")).toBe(true);
    expect(canDraftEstimate("WAITING_FOR_APPROVAL")).toBe(false);
  });

  it("sends only from diagnosis with a saved diagnosis and items", () => {
    expect(sendBlocker({ status: "RECEIVED", has_diagnosis: true }, 2)).toBe("notInDiagnosis");
    expect(sendBlocker({ status: "DIAGNOSIS", has_diagnosis: false }, 2)).toBe("needsDiagnosis");
    expect(sendBlocker({ status: "DIAGNOSIS", has_diagnosis: true }, 0)).toBe("empty");
    expect(sendBlocker({ status: "DIAGNOSIS", has_diagnosis: true }, 2)).toBeNull();
  });
});
