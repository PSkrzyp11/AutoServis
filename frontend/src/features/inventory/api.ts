import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { inventoryKeys, type PartFilters } from "@/features/inventory/query-keys";
import { callApi } from "@/lib/api/call";
import { apiClient } from "@/lib/api/client";
import type {
  Part,
  PartCreate,
  PartPage,
  PartUpdate,
  StockMovementCreate,
  StockMovementPage,
} from "@/lib/api/types";

export const MOVEMENTS_PAGE_SIZE = 10;

type PartPath = { workshop_id: string; part_id: string };

function partPath(workshopId: string, partId: string): { params: { path: PartPath } } {
  return { params: { path: { workshop_id: workshopId, part_id: partId } } };
}

export function useParts(workshopId: string, filters: PartFilters, enabled = true) {
  return useQuery({
    queryKey: inventoryKeys.list(workshopId, filters),
    enabled,
    placeholderData: keepPreviousData,
    queryFn: (): Promise<PartPage> =>
      callApi(() =>
        apiClient.GET("/api/v1/workshops/{workshop_id}/parts", {
          params: {
            path: { workshop_id: workshopId },
            query: {
              search: filters.search.trim() === "" ? undefined : filters.search.trim(),
              below_minimum: filters.belowMinimum,
              include_inactive: filters.includeInactive,
              sort_by: filters.sortBy,
              sort_order: filters.sortOrder,
              limit: filters.limit,
              offset: filters.offset,
            },
          },
        }),
      ),
  });
}

export function usePartMovements(workshopId: string, partId: string, offset: number) {
  return useQuery({
    queryKey: inventoryKeys.movements(workshopId, partId, offset),
    placeholderData: keepPreviousData,
    queryFn: (): Promise<StockMovementPage> =>
      callApi(() =>
        apiClient.GET("/api/v1/workshops/{workshop_id}/parts/{part_id}/movements", {
          params: {
            path: { workshop_id: workshopId, part_id: partId },
            query: { limit: MOVEMENTS_PAGE_SIZE, offset },
          },
        }),
      ),
  });
}

function useInvalidateInventory(workshopId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: inventoryKeys.workshop(workshopId) });
}

export function useCreatePart(workshopId: string) {
  const invalidate = useInvalidateInventory(workshopId);
  return useMutation({
    mutationFn: (payload: PartCreate): Promise<Part> =>
      callApi(() =>
        apiClient.POST("/api/v1/workshops/{workshop_id}/parts", {
          params: { path: { workshop_id: workshopId } },
          body: payload,
        }),
      ),
    onSuccess: invalidate,
  });
}

type PartUpdateVariables = { partId: string; payload: PartUpdate };

export function useUpdatePart(workshopId: string) {
  const invalidate = useInvalidateInventory(workshopId);
  return useMutation({
    mutationFn: ({ partId, payload }: PartUpdateVariables): Promise<Part> =>
      callApi(() =>
        apiClient.PATCH("/api/v1/workshops/{workshop_id}/parts/{part_id}", {
          ...partPath(workshopId, partId),
          body: payload,
        }),
      ),
    onSuccess: invalidate,
  });
}

export function useRecordMovement(workshopId: string, partId: string) {
  const invalidate = useInvalidateInventory(workshopId);
  return useMutation({
    mutationFn: (payload: StockMovementCreate): Promise<Part> =>
      callApi(() =>
        apiClient.POST("/api/v1/workshops/{workshop_id}/parts/{part_id}/movements", {
          ...partPath(workshopId, partId),
          body: payload,
        }),
      ),
    onSuccess: invalidate,
  });
}
