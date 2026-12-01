import { describe, expect, it } from "vitest";

import {
  createServiceEntrySchema,
  emptyServiceEntryForm,
  type ServiceEntryFormValues,
  toServiceEntryPayload,
} from "@/features/service-book/entry-form-schema";

const TODAY = "2026-12-01";
const translate = ((key: string) => key) as Parameters<typeof createServiceEntrySchema>[0];
const schema = createServiceEntrySchema(translate, TODAY);

function values(overrides: Partial<ServiceEntryFormValues>): ServiceEntryFormValues {
  return { ...emptyServiceEntryForm(TODAY), description: "Wymiana oleju", ...overrides };
}

function errorsFor(input: ServiceEntryFormValues): Record<string, string | undefined> {
  const result = schema.safeParse(input);
  if (result.success) {
    return {};
  }
  return Object.fromEntries(
    result.error.issues.map((issue) => [String(issue.path[0]), issue.message]),
  );
}

describe("service entry form", () => {
  it("accepts a minimal entry dated today", () => {
    expect(errorsFor(values({}))).toEqual({});
  });

  it("rejects future dates, bad mileage and too short texts", () => {
    expect(
      errorsFor(
        values({
          performedOn: "2026-12-02",
          mileageKm: "12a",
          description: "x",
          workshopName: "y",
        }),
      ),
    ).toEqual({
      performedOn: "dateInFuture",
      mileageKm: "invalidMileage",
      description: "textTooShort",
      workshopName: "textTooShort",
    });
    expect(errorsFor(values({ performedOn: "" }))).toEqual({ performedOn: "required" });
  });

  it("builds the payload with nulls for empty optional fields", () => {
    expect(toServiceEntryPayload(values({ description: "  Wymiana oleju  " }))).toEqual({
      performed_on: TODAY,
      mileage_km: null,
      maintenance_kind: null,
      description: "Wymiana oleju",
      workshop_name: null,
    });
    expect(
      toServiceEntryPayload(
        values({
          mileageKm: "84 250",
          maintenanceKind: "BRAKE_FLUID",
          workshopName: " Auto Naprawa Bemowo ",
        }),
      ),
    ).toEqual({
      performed_on: TODAY,
      mileage_km: 84250,
      maintenance_kind: "BRAKE_FLUID",
      description: "Wymiana oleju",
      workshop_name: "Auto Naprawa Bemowo",
    });
  });
});
