import { type DayKey, daysBetween } from "@/lib/day-keys";
import type { MaintenanceState, MaintenanceStatus, ServiceHistoryRecord } from "@/lib/api/types";

const STATE_PRIORITY: Record<MaintenanceState, number> = {
  OVERDUE: 0,
  DUE_SOON: 1,
  OK: 2,
  UNKNOWN: 3,
};

export type DueDistance = {
  days: number | null;
  kilometres: number | null;
};

export function sortPlan(plan: readonly MaintenanceStatus[]): MaintenanceStatus[] {
  return plan
    .map((item, index) => ({ item, index }))
    .sort(
      (left, right) =>
        STATE_PRIORITY[left.item.state] - STATE_PRIORITY[right.item.state] ||
        left.index - right.index,
    )
    .map(({ item }) => item);
}

export function dueDistance(
  item: MaintenanceStatus,
  today: DayKey,
  currentMileageKm: number | null,
): DueDistance {
  return {
    days: item.due_on === null ? null : daysBetween(today, item.due_on),
    kilometres:
      item.due_mileage_km === null || currentMileageKm === null
        ? null
        : item.due_mileage_km - currentMileageKm,
  };
}

export function needsAttention(item: MaintenanceStatus): boolean {
  return item.state === "OVERDUE" || item.state === "DUE_SOON";
}

export function recordDate(record: ServiceHistoryRecord): string {
  return record.source === "WORKSHOP_ORDER" ? record.completed_on : record.performed_on;
}

export function recordMileage(record: ServiceHistoryRecord): number | null {
  return record.source === "WORKSHOP_ORDER" ? record.intake_mileage_km : record.mileage_km;
}

export function recordKey(record: ServiceHistoryRecord): string {
  return record.source === "WORKSHOP_ORDER" ? `order-${record.order_id}` : `entry-${record.id}`;
}
