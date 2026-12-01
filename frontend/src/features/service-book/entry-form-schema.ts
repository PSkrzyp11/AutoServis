import { z } from "zod";

import type { ValidationTranslator } from "@/features/auth/schemas";
import { MAINTENANCE_KINDS, type MaintenanceKind, type ServiceEntryCreate } from "@/lib/api/types";
import type { DayKey } from "@/lib/day-keys";

const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MILEAGE_PATTERN = /^\d{1,7}$/;
const DIGIT_GROUP_SEPARATORS = /[\s.]/g;
const TEXT_MIN_LENGTH = 2;
export const DESCRIPTION_MAX_LENGTH = 500;
export const WORKSHOP_NAME_MAX_LENGTH = 200;
export const NO_MAINTENANCE_KIND = "";

export type MaintenanceKindOption = MaintenanceKind | typeof NO_MAINTENANCE_KIND;

function normalizeMileage(value: string): string {
  return value.replace(DIGIT_GROUP_SEPARATORS, "");
}

export function toMaintenanceKindOption(value: string): MaintenanceKindOption {
  return MAINTENANCE_KINDS.find((kind) => kind === value) ?? NO_MAINTENANCE_KIND;
}

export function createServiceEntrySchema(t: ValidationTranslator, today: DayKey) {
  return z.object({
    performedOn: z
      .string()
      .trim()
      .min(1, { error: t("required") })
      .refine((value) => value === "" || DAY_KEY_PATTERN.test(value), {
        error: t("invalidDate"),
      })
      .refine((value) => !DAY_KEY_PATTERN.test(value) || value <= today, {
        error: t("dateInFuture"),
      }),
    mileageKm: z
      .string()
      .trim()
      .refine((value) => value === "" || MILEAGE_PATTERN.test(normalizeMileage(value)), {
        error: t("invalidMileage"),
      }),
    maintenanceKind: z.string(),
    description: z
      .string()
      .trim()
      .min(TEXT_MIN_LENGTH, { error: t("textTooShort", { min: TEXT_MIN_LENGTH }) })
      .max(DESCRIPTION_MAX_LENGTH, { error: t("textTooLong", { max: DESCRIPTION_MAX_LENGTH }) }),
    workshopName: z
      .string()
      .trim()
      .refine((value) => value === "" || value.length >= TEXT_MIN_LENGTH, {
        error: t("textTooShort", { min: TEXT_MIN_LENGTH }),
      })
      .refine((value) => value.length <= WORKSHOP_NAME_MAX_LENGTH, {
        error: t("textTooLong", { max: WORKSHOP_NAME_MAX_LENGTH }),
      }),
  });
}

export type ServiceEntryFormValues = z.infer<ReturnType<typeof createServiceEntrySchema>>;

export function emptyServiceEntryForm(today: DayKey): ServiceEntryFormValues {
  return {
    performedOn: today,
    mileageKm: "",
    maintenanceKind: NO_MAINTENANCE_KIND,
    description: "",
    workshopName: "",
  };
}

export function toServiceEntryPayload(values: ServiceEntryFormValues): ServiceEntryCreate {
  const mileage = normalizeMileage(values.mileageKm.trim());
  const kind = toMaintenanceKindOption(values.maintenanceKind);
  const workshopName = values.workshopName.trim();
  return {
    performed_on: values.performedOn.trim(),
    mileage_km: mileage === "" ? null : Number(mileage),
    maintenance_kind: kind === NO_MAINTENANCE_KIND ? null : kind,
    description: values.description.trim(),
    workshop_name: workshopName === "" ? null : workshopName,
  };
}
