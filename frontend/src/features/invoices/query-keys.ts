import { orderKeys } from "@/features/orders/query-keys";
import type { InvoiceStatus } from "@/lib/api/types";

export type InvoiceListFilters = {
  status: InvoiceStatus | null;
  search: string;
  offset: number;
};

export const invoiceKeys = {
  client: (orderId: string) => [...orderKeys.all, "invoice", "client", orderId] as const,
  staff: (workshopId: string, invoiceId: string) =>
    [...orderKeys.all, "invoice", "staff", workshopId, invoiceId] as const,
  list: (workshopId: string, filters: InvoiceListFilters) =>
    [...orderKeys.all, "invoices", workshopId, filters] as const,
  billingProfile: ["billing-profile"] as const,
};
