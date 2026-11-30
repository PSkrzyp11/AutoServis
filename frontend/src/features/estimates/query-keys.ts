import { orderKeys } from "@/features/orders/query-keys";

export const estimateKeys = {
  staff: (workshopId: string, orderId: string) =>
    [...orderKeys.all, "estimates", "staff", workshopId, orderId] as const,
  client: (orderId: string) => [...orderKeys.all, "estimates", "client", orderId] as const,
};
