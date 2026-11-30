import type { OrderStatus } from "@/lib/api/types";

export const PROGRESS_STEPS = [
  "RECEIVED",
  "DIAGNOSIS",
  "WAITING_FOR_APPROVAL",
  "IN_PROGRESS",
  "READY",
  "COMPLETED",
] as const satisfies readonly OrderStatus[];

export type ProgressStep = (typeof PROGRESS_STEPS)[number];

const STEP_OF_STATUS: Record<OrderStatus, ProgressStep | null> = {
  RECEIVED: "RECEIVED",
  DIAGNOSIS: "DIAGNOSIS",
  WAITING_FOR_APPROVAL: "WAITING_FOR_APPROVAL",
  WAITING_FOR_PARTS: "IN_PROGRESS",
  IN_PROGRESS: "IN_PROGRESS",
  READY: "READY",
  COMPLETED: "COMPLETED",
  CANCELLED: null,
};

export function currentProgressIndex(status: OrderStatus): number | null {
  const step = STEP_OF_STATUS[status];
  return step === null ? null : PROGRESS_STEPS.indexOf(step);
}

export function isClosedStatus(status: OrderStatus): boolean {
  return status === "COMPLETED" || status === "CANCELLED";
}
