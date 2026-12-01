import { describe, expect, it } from "vitest";

import { DASHBOARD } from "@/features/dashboard/dashboard-test-data";
import { deltaOf, kpisOf, openOrdersTotal, toneOf } from "@/features/dashboard/metrics";
import {
  activePreset,
  isDayKey,
  periodFromParams,
  periodLength,
  periodQuery,
  presetPeriod,
  validatePeriod,
} from "@/features/dashboard/period";

const TODAY = "2026-12-01";

describe("dashboard period", () => {
  it("builds presets ending today and recognises them back", () => {
    const month = presetPeriod(30, TODAY);

    expect(month).toEqual({ from: "2026-11-02", to: TODAY });
    expect(periodLength(month)).toBe(30);
    expect(activePreset(month, TODAY)).toBe(30);
    expect(activePreset(presetPeriod(7, TODAY), TODAY)).toBe(7);
    expect(activePreset({ from: "2026-11-02", to: "2026-11-30" }, TODAY)).toBeNull();
    expect(periodQuery(month)).toEqual({ from: "2026-11-02", to: TODAY });
  });

  it("reads a valid period from the address and falls back to 30 days", () => {
    expect(periodFromParams("2026-01-01", "2026-03-31", TODAY)).toEqual({
      from: "2026-01-01",
      to: "2026-03-31",
    });
    expect(periodFromParams(null, null, TODAY)).toEqual(presetPeriod(30, TODAY));
    expect(periodFromParams("2026-03-31", "2026-01-01", TODAY)).toEqual(presetPeriod(30, TODAY));
    expect(periodFromParams("2026-02-30", TODAY, TODAY)).toEqual(presetPeriod(30, TODAY));
  });

  it("validates custom ranges", () => {
    expect(isDayKey("2024-02-29")).toBe(true);
    expect(isDayKey("2026-02-29")).toBe(false);
    expect(validatePeriod("", TODAY)).toBe("invalidDate");
    expect(validatePeriod(TODAY, "2026-11-30")).toBe("periodReversed");
    expect(validatePeriod("2025-11-30", TODAY)).toBe("periodTooLong");
    expect(validatePeriod("2025-12-01", TODAY)).toBeNull();
  });
});

describe("dashboard figures", () => {
  it("compares every figure with the previous period", () => {
    const kpis = Object.fromEntries(kpisOf(DASHBOARD).map((kpi) => [kpi.key, kpi]));

    expect(kpis.invoiced?.delta).toEqual({
      kind: "relative",
      value: 0.24,
      trend: "up",
      tone: "good",
    });
    expect(kpis.paid?.delta).toBeNull();
    expect(kpis.repairTime?.delta).toMatchObject({ trend: "down", tone: "good" });
    expect(kpis.acceptance?.delta?.kind).toBe("points");
    expect(kpis.acceptance?.delta?.value).toBeCloseTo(10);
    expect(kpis.noShow?.delta).toMatchObject({ trend: "down", tone: "good" });
    expect(kpis.noShow?.delta?.value).toBeCloseTo(-7.5);
  });

  it("treats a missing value as no comparison and a flat value as neutral", () => {
    expect(deltaOf("hours", null, 12, false)).toBeNull();
    expect(deltaOf("count", 5, 5, true)).toEqual({
      kind: "relative",
      value: 0,
      trend: "flat",
      tone: "neutral",
    });
    expect(toneOf("up", false)).toBe("bad");
    expect(openOrdersTotal(DASHBOARD)).toBe(7);
  });
});
