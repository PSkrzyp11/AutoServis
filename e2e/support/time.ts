const WORKSHOP_DAY_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Warsaw",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function workshopDayKey(timestamp: string): string {
  return WORKSHOP_DAY_FORMATTER.format(new Date(timestamp));
}
