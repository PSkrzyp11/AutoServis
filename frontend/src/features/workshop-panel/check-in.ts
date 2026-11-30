const MILEAGE_PATTERN = /^\d{1,7}$/;
const DIGIT_GROUP_SEPARATORS = /[\s.]/g;

export type CheckInMileage =
  { ok: true; mileageKm: number } | { ok: false; error: "invalidMileage" | "mileageBelowRecorded" };

export function parseCheckInMileage(
  value: string,
  recordedMileageKm: number | null,
): CheckInMileage {
  const digits = value.replace(DIGIT_GROUP_SEPARATORS, "");
  if (!MILEAGE_PATTERN.test(digits)) {
    return { ok: false, error: "invalidMileage" };
  }
  const mileageKm = Number(digits);
  if (recordedMileageKm !== null && mileageKm < recordedMileageKm) {
    return { ok: false, error: "mileageBelowRecorded" };
  }
  return { ok: true, mileageKm };
}
