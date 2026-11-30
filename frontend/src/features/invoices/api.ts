import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { invoiceKeys, type InvoiceListFilters } from "@/features/invoices/query-keys";
import { orderKeys } from "@/features/orders/query-keys";
import { callApi, callApiWithoutContent } from "@/lib/api/call";
import { apiClient } from "@/lib/api/client";
import { isApiErrorWithStatus } from "@/lib/api/errors";
import type {
  BillingProfile,
  BillingProfileUpdate,
  Invoice,
  InvoicePage,
  InvoicePdfLink,
  PaymentRecord,
  StaffInvoice,
} from "@/lib/api/types";

export const INVOICE_LIST_PAGE_SIZE = 20;
const NOT_FOUND_STATUS = 404;

export type InvoiceTarget =
  { kind: "client"; orderId: string } | { kind: "staff"; workshopId: string; invoiceId: string };

export function useClientInvoice(orderId: string, enabled: boolean) {
  return useQuery({
    queryKey: invoiceKeys.client(orderId),
    enabled,
    queryFn: (): Promise<Invoice> =>
      callApi(() =>
        apiClient.GET("/api/v1/orders/{order_id}/invoice", {
          params: { path: { order_id: orderId } },
        }),
      ),
  });
}

export function useStaffInvoice(workshopId: string, invoiceId: string | null) {
  return useQuery({
    queryKey: invoiceKeys.staff(workshopId, invoiceId ?? "none"),
    enabled: invoiceId !== null,
    queryFn: (): Promise<StaffInvoice> =>
      callApi(() =>
        apiClient.GET("/api/v1/workshops/{workshop_id}/invoices/{invoice_id}", {
          params: { path: { workshop_id: workshopId, invoice_id: invoiceId ?? "" } },
        }),
      ),
  });
}

export function useInvoiceList(workshopId: string, filters: InvoiceListFilters) {
  return useQuery({
    queryKey: invoiceKeys.list(workshopId, filters),
    placeholderData: keepPreviousData,
    queryFn: (): Promise<InvoicePage> =>
      callApi(() =>
        apiClient.GET("/api/v1/workshops/{workshop_id}/invoices", {
          params: {
            path: { workshop_id: workshopId },
            query: {
              status: filters.status ?? undefined,
              search: filters.search.trim() === "" ? undefined : filters.search.trim(),
              limit: INVOICE_LIST_PAGE_SIZE,
              offset: filters.offset,
            },
          },
        }),
      ),
  });
}

function fetchPdfLink(target: InvoiceTarget): Promise<InvoicePdfLink> {
  if (target.kind === "client") {
    return callApi(() =>
      apiClient.GET("/api/v1/orders/{order_id}/invoice/pdf", {
        params: { path: { order_id: target.orderId } },
      }),
    );
  }
  return callApi(() =>
    apiClient.GET("/api/v1/workshops/{workshop_id}/invoices/{invoice_id}/pdf", {
      params: { path: { workshop_id: target.workshopId, invoice_id: target.invoiceId } },
    }),
  );
}

export function useInvoicePdf(target: InvoiceTarget) {
  return useMutation({
    mutationFn: () => fetchPdfLink(target),
    onSuccess: (link) => {
      window.location.assign(link.url);
    },
  });
}

export function useIssueInvoice(workshopId: string, orderId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (): Promise<StaffInvoice> =>
      callApi(() =>
        apiClient.POST("/api/v1/workshops/{workshop_id}/orders/{order_id}/invoice", {
          params: { path: { workshop_id: workshopId, order_id: orderId } },
        }),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: orderKeys.all }),
  });
}

type PaymentVariables = { invoiceId: string; payment: PaymentRecord };

export function useRecordPayment(workshopId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ invoiceId, payment }: PaymentVariables): Promise<StaffInvoice> =>
      callApi(() =>
        apiClient.POST("/api/v1/workshops/{workshop_id}/invoices/{invoice_id}/payment", {
          params: { path: { workshop_id: workshopId, invoice_id: invoiceId } },
          body: payment,
        }),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: orderKeys.all }),
  });
}

export function useBillingProfile() {
  return useQuery({
    queryKey: invoiceKeys.billingProfile,
    queryFn: async (): Promise<BillingProfile | null> => {
      try {
        return await callApi(() => apiClient.GET("/api/v1/users/me/billing-profile"));
      } catch (error) {
        if (isApiErrorWithStatus(error, NOT_FOUND_STATUS)) {
          return null;
        }
        throw error;
      }
    },
  });
}

export function useSaveBillingProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: BillingProfileUpdate): Promise<BillingProfile> =>
      callApi(() => apiClient.PUT("/api/v1/users/me/billing-profile", { body: payload })),
    onSuccess: (saved) => queryClient.setQueryData(invoiceKeys.billingProfile, saved),
  });
}

export function useDeleteBillingProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      callApiWithoutContent(() => apiClient.DELETE("/api/v1/users/me/billing-profile")),
    onSuccess: () => queryClient.setQueryData(invoiceKeys.billingProfile, null),
  });
}
