import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { estimateKeys } from "@/features/estimates/query-keys";
import { inventoryKeys } from "@/features/inventory/query-keys";
import { orderKeys } from "@/features/orders/query-keys";
import { callApi } from "@/lib/api/call";
import { apiClient } from "@/lib/api/client";
import type {
  Estimate,
  EstimateDecisionOnBehalf,
  EstimateItemsUpdate,
  StaffEstimate,
} from "@/lib/api/types";

type EstimatePath = { workshop_id: string; order_id: string; estimate_id: string };

function estimatePath(
  workshopId: string,
  orderId: string,
  estimateId: string,
): { params: { path: EstimatePath } } {
  return {
    params: { path: { workshop_id: workshopId, order_id: orderId, estimate_id: estimateId } },
  };
}

function useInvalidateOrderData() {
  const queryClient = useQueryClient();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: orderKeys.all });
    await queryClient.invalidateQueries({ queryKey: inventoryKeys.all });
  };
}

export function useStaffEstimates(workshopId: string, orderId: string) {
  return useQuery({
    queryKey: estimateKeys.staff(workshopId, orderId),
    queryFn: (): Promise<StaffEstimate[]> =>
      callApi(() =>
        apiClient.GET("/api/v1/workshops/{workshop_id}/orders/{order_id}/estimates", {
          params: { path: { workshop_id: workshopId, order_id: orderId } },
        }),
      ),
  });
}

export function useCreateEstimate(workshopId: string, orderId: string) {
  const invalidate = useInvalidateOrderData();
  return useMutation({
    mutationFn: (): Promise<StaffEstimate> =>
      callApi(() =>
        apiClient.POST("/api/v1/workshops/{workshop_id}/orders/{order_id}/estimates", {
          params: { path: { workshop_id: workshopId, order_id: orderId } },
        }),
      ),
    onSettled: invalidate,
  });
}

type ItemsVariables = { estimateId: string; payload: EstimateItemsUpdate };

export function useSaveEstimateItems(workshopId: string, orderId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ estimateId, payload }: ItemsVariables): Promise<StaffEstimate> =>
      callApi(() =>
        apiClient.PUT(
          "/api/v1/workshops/{workshop_id}/orders/{order_id}/estimates/{estimate_id}/items",
          { ...estimatePath(workshopId, orderId, estimateId), body: payload },
        ),
      ),
    onSuccess: (saved) =>
      queryClient.setQueryData<StaffEstimate[]>(
        estimateKeys.staff(workshopId, orderId),
        (previous) => previous?.map((estimate) => (estimate.id === saved.id ? saved : estimate)),
      ),
  });
}

export function useSendEstimate(workshopId: string, orderId: string) {
  const invalidate = useInvalidateOrderData();
  return useMutation({
    mutationFn: (estimateId: string): Promise<StaffEstimate> =>
      callApi(() =>
        apiClient.POST(
          "/api/v1/workshops/{workshop_id}/orders/{order_id}/estimates/{estimate_id}/send",
          estimatePath(workshopId, orderId, estimateId),
        ),
      ),
    onSettled: invalidate,
  });
}

type DecisionVariables = { estimateId: string; payload: EstimateDecisionOnBehalf };

export function useRecordEstimateDecision(workshopId: string, orderId: string) {
  const invalidate = useInvalidateOrderData();
  return useMutation({
    mutationFn: ({ estimateId, payload }: DecisionVariables): Promise<StaffEstimate> =>
      callApi(() =>
        apiClient.POST(
          "/api/v1/workshops/{workshop_id}/orders/{order_id}/estimates/{estimate_id}/decision",
          { ...estimatePath(workshopId, orderId, estimateId), body: payload },
        ),
      ),
    onSettled: invalidate,
  });
}

export function useClientEstimates(orderId: string) {
  return useQuery({
    queryKey: estimateKeys.client(orderId),
    queryFn: (): Promise<Estimate[]> =>
      callApi(() =>
        apiClient.GET("/api/v1/orders/{order_id}/estimates", {
          params: { path: { order_id: orderId } },
        }),
      ),
  });
}

type ClientEstimatePath = { params: { path: { order_id: string; estimate_id: string } } };

function clientEstimatePath(orderId: string, estimateId: string): ClientEstimatePath {
  return { params: { path: { order_id: orderId, estimate_id: estimateId } } };
}

export function useAcceptEstimate(orderId: string) {
  const invalidate = useInvalidateOrderData();
  return useMutation({
    mutationFn: (estimateId: string): Promise<Estimate> =>
      callApi(() =>
        apiClient.POST(
          "/api/v1/orders/{order_id}/estimates/{estimate_id}/accept",
          clientEstimatePath(orderId, estimateId),
        ),
      ),
    onSettled: invalidate,
  });
}

type RejectionVariables = { estimateId: string; reason: string | null };

export function useRejectEstimate(orderId: string) {
  const invalidate = useInvalidateOrderData();
  return useMutation({
    mutationFn: ({ estimateId, reason }: RejectionVariables): Promise<Estimate> =>
      callApi(() =>
        apiClient.POST("/api/v1/orders/{order_id}/estimates/{estimate_id}/reject", {
          ...clientEstimatePath(orderId, estimateId),
          body: { reason },
        }),
      ),
    onSettled: invalidate,
  });
}
