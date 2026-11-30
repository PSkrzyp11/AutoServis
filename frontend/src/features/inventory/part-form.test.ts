import { describe, expect, it } from "vitest";

import {
  EMPTY_MOVEMENT_DRAFT,
  EMPTY_PART_DRAFT,
  toMovementPayload,
  toPartCreatePayload,
  toPartDraft,
  validateMovementDraft,
  validatePartDraft,
} from "@/features/inventory/part-form";
import type { Part } from "@/lib/api/types";

const PART: Part = {
  id: "part-1",
  sku: "OLEJ-5W30",
  name: "Olej silnikowy 5W-30",
  unit: "LITER",
  unit_price_net: "42.50",
  vat_rate: "23.00",
  quantity: "12.00",
  min_quantity: "10.00",
  is_active: true,
  unit_price_gross: "52.28",
  is_below_minimum: false,
};

describe("part form", () => {
  it("validates a new part", () => {
    expect(
      validatePartDraft(
        { ...EMPTY_PART_DRAFT, sku: "bad sku", name: "O", initialQuantity: "-1" },
        true,
      ),
    ).toEqual({
      sku: "invalidSku",
      name: "partNameLength",
      priceNet: "invalidPrice",
      initialQuantity: "invalidQuantity",
    });
  });

  it("skips the initial quantity when editing", () => {
    expect(validatePartDraft({ ...toPartDraft(PART), initialQuantity: "x" }, false)).toEqual({});
  });

  it("builds the create payload with an upper case SKU", () => {
    const draft = {
      ...EMPTY_PART_DRAFT,
      sku: "klocki-przod",
      name: " Klocki hamulcowe ",
      priceNet: "129,99",
      minQuantity: "2",
      initialQuantity: "4",
    };

    expect(toPartCreatePayload(draft)).toEqual({
      sku: "KLOCKI-PRZOD",
      name: "Klocki hamulcowe",
      unit: "PIECE",
      unit_price_net: "129.99",
      vat_rate: "23",
      min_quantity: "2",
      initial_quantity: "4",
    });
  });

  it("maps a part back to the form", () => {
    expect(toPartDraft(PART)).toMatchObject({
      unit: "LITER",
      priceNet: "42,5",
      vatRate: "23",
      minQuantity: "10",
    });
  });
});

describe("movement form", () => {
  it("requires a positive delivery", () => {
    expect(validateMovementDraft({ ...EMPTY_MOVEMENT_DRAFT, quantity: "-1" })).toEqual({
      quantity: "invalidDelivery",
    });
    expect(validateMovementDraft({ ...EMPTY_MOVEMENT_DRAFT, quantity: "5" })).toEqual({});
  });

  it("requires a non zero correction with a note", () => {
    const correction = { reason: "CORRECTION" as const, quantity: "0", note: " " };

    expect(validateMovementDraft(correction)).toEqual({
      quantity: "invalidCorrection",
      note: "noteRequired",
    });
    expect(
      validateMovementDraft({ ...correction, quantity: "-2,5", note: "Inwentaryzacja" }),
    ).toEqual({});
  });

  it("sends the delta with two decimals", () => {
    expect(
      toMovementPayload({ reason: "CORRECTION", quantity: "-2,5", note: " Inwentaryzacja " }),
    ).toEqual({ reason: "CORRECTION", delta: "-2.50", note: "Inwentaryzacja" });
    expect(toMovementPayload({ ...EMPTY_MOVEMENT_DRAFT, quantity: "3" })).toEqual({
      reason: "DELIVERY",
      delta: "3.00",
      note: null,
    });
  });
});
