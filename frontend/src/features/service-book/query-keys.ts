import { orderKeys } from "@/features/orders/query-keys";

export const serviceBookKeys = {
  vehicle: (vehicleId: string) => [...orderKeys.all, "service-book", vehicleId] as const,
  staffHistory: (workshopId: string, orderId: string) =>
    [...orderKeys.all, "vehicle-history", workshopId, orderId] as const,
};
