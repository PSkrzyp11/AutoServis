import { describe, expect, it } from "vitest";

import { estimateTotals, lineAmounts } from "@/features/estimates/estimate-pricing";

describe("estimate pricing", () => {
  it("rounds every line to grosze like the server", () => {
    expect(
      lineAmounts({ type: "PART", quantity: "3", unitPriceNet: "0,35", vatRate: "23.00" }),
    ).toEqual({ net: "1.05", vat: "0.24", gross: "1.29" });
    expect(
      lineAmounts({ type: "LABOR", quantity: "1,5", unitPriceNet: "150", vatRate: "23" }),
    ).toEqual({ net: "225.00", vat: "51.75", gross: "276.75" });
  });

  it("sums labor and parts separately", () => {
    const totals = estimateTotals([
      { type: "PART", quantity: "2", unitPriceNet: "189.90", vatRate: "23" },
      { type: "PART", quantity: "4", unitPriceNet: "29.10", vatRate: "23" },
      { type: "LABOR", quantity: "1.5", unitPriceNet: "150", vatRate: "23" },
    ]);

    expect(totals).toEqual({
      laborNet: "225.00",
      partsNet: "496.20",
      totalNet: "721.20",
      totalVat: "165.87",
      totalGross: "887.07",
    });
  });

  it("returns zeros for an empty estimate", () => {
    expect(estimateTotals([]).totalGross).toBe("0.00");
  });
});
