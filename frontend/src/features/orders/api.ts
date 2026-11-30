import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { orderKeys } from "@/features/orders/query-keys";
import { moveOrderOnBoard } from "@/features/orders/order-board";
import { callApi } from "@/lib/api/call";
import { apiClient } from "@/lib/api/client";
import type {
  ClientOrderDetail,
  ClientOrderPage,
  OrderBoard,
  OrderScope,
  OrderStatusChange,
  StaffOrderDetail,
} from "@/lib/api/types";

const MY_ORDERS_PAGE_SIZE = 50;

type OrderPath = { workshop_id: string; order_id: string };

function orderPath(workshopId: string, orderId: string): { params: { path: OrderPath } } {
  return { params: { path: { workshop_id: workshopId, order_id: orderId } } };
}

export function useOrderBoard(workshopId: string) {
  return useQuery({
    queryKey: orderKeys.board(workshopId),
    queryFn: (): Promise<OrderBoard> =>
      callApi(() =>
        apiClient.GET("/api/v1/workshops/{workshop_id}/orders/board", {
          params: { path: { workshop_id: workshopId } },
        }),
      ),
  });
}

export function useStaffOrder(workshopId: string, orderId: string) {
  return useQuery({
    queryKey: orderKeys.staffDetail(workshopId, orderId),
    queryFn: (): Promise<StaffOrderDetail> =>
      callApi(() =>
        apiClient.GET(
          "/api/v1/workshops/{workshop_id}/orders/{order_id}",
          orderPath(workshopId, orderId),
        ),
      ),
  });
}

type StatusChangeVariables = { orderId: string; change: OrderStatusChange };

export function useChangeOrderStatus(workshopId: string) {
  const queryClient = useQueryClient();
  const boardKey = orderKeys.board(workshopId);
  return useMutation({
    mutationFn: ({ orderId, change }: StatusChangeVariables): Promise<StaffOrderDetail> =>
      callApi(() =>
        apiClient.POST("/api/v1/workshops/{workshop_id}/orders/{order_id}/status", {
          ...orderPath(workshopId, orderId),
          body: change,
        }),
      ),
    onMutate: async ({ orderId, change }) => {
      await queryClient.cancelQueries({ queryKey: boardKey });
      const previous = queryClient.getQueryData<OrderBoard>(boardKey);
      if (previous) {
        queryClient.setQueryData<OrderBoard>(
          boardKey,
          moveOrderOnBoard(previous, orderId, change.status, new Date().toISOString()),
        );
      }
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(boardKey, context.previous);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: orderKeys.all }),
  });
}

export function useSaveDiagnosis(workshopId: string, orderId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (diagnosis: string): Promise<StaffOrderDetail> =>
      callApi(() =>
        apiClient.PUT("/api/v1/workshops/{workshop_id}/orders/{order_id}/diagnosis", {
          ...orderPath(workshopId, orderId),
          body: { diagnosis },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: orderKeys.all }),
  });
}

export function useAssignMechanic(workshopId: string, orderId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (mechanicId: string | null): Promise<StaffOrderDetail> =>
      callApi(() =>
        apiClient.PUT("/api/v1/workshops/{workshop_id}/orders/{order_id}/mechanic", {
          ...orderPath(workshopId, orderId),
          body: { mechanic_id: mechanicId },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: orderKeys.all }),
  });
}

export function useClaimOrder(workshopId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (orderId: string): Promise<StaffOrderDetail> =>
      callApi(() =>
        apiClient.POST(
          "/api/v1/workshops/{workshop_id}/orders/{order_id}/claim",
          orderPath(workshopId, orderId),
        ),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: orderKeys.all }),
  });
}

export function useMyOrders(scope: OrderScope) {
  return useQuery({
    queryKey: orderKeys.mine(scope),
    queryFn: (): Promise<ClientOrderPage> =>
      callApi(() =>
        apiClient.GET("/api/v1/orders/mine", {
          params: { query: { scope, limit: MY_ORDERS_PAGE_SIZE } },
        }),
      ),
  });
}

export function useClientOrder(orderId: string) {
  return useQuery({
    queryKey: orderKeys.clientDetail(orderId),
    queryFn: (): Promise<ClientOrderDetail> =>
      callApi(() =>
        apiClient.GET("/api/v1/orders/{order_id}", {
          params: { path: { order_id: orderId } },
        }),
      ),
  });
}
