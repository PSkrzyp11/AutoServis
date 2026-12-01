import { addDays, type DayKey, daysBetween } from "@/lib/day-keys";

export const DASHBOARD_FROM_PARAM = "from";
export const DASHBOARD_TO_PARAM = "to";
export const PERIOD_PRESET_DAYS = [7, 30, 90] as const;
export const DEFAULT_PERIOD_DAYS = 30;
export const MAX_PERIOD_DAYS = 366;

const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_KEY_LENGTH = 10;

export type DashboardPeriod = {
  from: DayKey;
  to: DayKey;
};

export type PeriodError = "invalidDate" | "periodReversed" | "periodTooLong";

export function isDayKey(value: string): boolean {
  if (!DAY_KEY_PATTERN.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, DAY_KEY_LENGTH) === value;
}

export function periodLength(period: DashboardPeriod): number {
  return daysBetween(period.from, period.to) + 1;
}

export function presetPeriod(days: number, today: DayKey): DashboardPeriod {
  return { from: addDays(today, 1 - days), to: today };
}

export function validatePeriod(from: string, to: string): PeriodError | null {
  if (!isDayKey(from) || !isDayKey(to)) {
    return "invalidDate";
  }
  if (to < from) {
    return "periodReversed";
  }
  if (periodLength({ from, to }) > MAX_PERIOD_DAYS) {
    return "periodTooLong";
  }
  return null;
}

export function periodFromParams(
  from: string | null,
  to: string | null,
  today: DayKey,
): DashboardPeriod {
  if (from !== null && to !== null && validatePeriod(from, to) === null) {
    return { from, to };
  }
  return presetPeriod(DEFAULT_PERIOD_DAYS, today);
}

export function activePreset(period: DashboardPeriod, today: DayKey): number | null {
  if (period.to !== today) {
    return null;
  }
  const length = periodLength(period);
  return PERIOD_PRESET_DAYS.find((days) => days === length) ?? null;
}

export function periodQuery(period: DashboardPeriod): Record<string, string> {
  return { [DASHBOARD_FROM_PARAM]: period.from, [DASHBOARD_TO_PARAM]: period.to };
}
