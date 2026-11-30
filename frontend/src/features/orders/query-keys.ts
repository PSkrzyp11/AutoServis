import type { OrderScope } from "@/lib/api/types";

export const orderKeys = {
  all: ["orders"] as const,
  board: (workshopId: string) => ["orders", "board", workshopId] as const,
  staffDetail: (workshopId: string, orderId: string) =>
    ["orders", "staff", workshopId, orderId] as const,
  mine: (scope: OrderScope) => ["orders", "mine", scope] as const,
  clientDetail: (orderId: string) => ["orders", "client", orderId] as const,
};
