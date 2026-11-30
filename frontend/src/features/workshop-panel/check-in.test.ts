import { describe, expect, it } from "vitest";

import { parseCheckInMileage } from "@/features/workshop-panel/check-in";

describe("parseCheckInMileage", () => {
  it("accepts digits with spaces or dots between groups", () => {
    expect(parseCheckInMileage("84 250", null)).toEqual({ ok: true, mileageKm: 84250 });
    expect(parseCheckInMileage("120.500", 120500)).toEqual({ ok: true, mileageKm: 120500 });
  });

  it("rejects empty and non numeric readings", () => {
    expect(parseCheckInMileage("", null)).toEqual({ ok: false, error: "invalidMileage" });
    expect(parseCheckInMileage("12a", null)).toEqual({ ok: false, error: "invalidMileage" });
    expect(parseCheckInMileage("-5", null)).toEqual({ ok: false, error: "invalidMileage" });
  });

  it("rejects a reading lower than the recorded one", () => {
    expect(parseCheckInMileage("89999", 90000)).toEqual({
      ok: false,
      error: "mileageBelowRecorded",
    });
  });
});
