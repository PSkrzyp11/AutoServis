import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { fileNameFromDisposition, saveBlob } from "@/features/service-book/download";
import { serviceBookKeys } from "@/features/service-book/query-keys";
import { callApi, callApiWithoutContent } from "@/lib/api/call";
import { apiClient } from "@/lib/api/client";
import { toApiError, toNetworkError } from "@/lib/api/errors";
import type {
  OwnEntryRecord,
  ServiceBook,
  ServiceEntryCreate,
  StaffVehicleHistory,
} from "@/lib/api/types";

function vehiclePath(vehicleId: string) {
  return { params: { path: { vehicle_id: vehicleId } } };
}

export function useServiceBook(vehicleId: string) {
  return useQuery({
    queryKey: serviceBookKeys.vehicle(vehicleId),
    queryFn: (): Promise<ServiceBook> =>
      callApi(() =>
        apiClient.GET("/api/v1/vehicles/{vehicle_id}/service-book", vehiclePath(vehicleId)),
      ),
  });
}

function useRefreshServiceBook(vehicleId: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: serviceBookKeys.vehicle(vehicleId) }),
      queryClient.invalidateQueries({ queryKey: ["vehicles"] }),
    ]);
}

export function useAddServiceEntry(vehicleId: string) {
  const refresh = useRefreshServiceBook(vehicleId);
  return useMutation({
    mutationFn: (payload: ServiceEntryCreate): Promise<OwnEntryRecord> =>
      callApi(() =>
        apiClient.POST("/api/v1/vehicles/{vehicle_id}/service-book/entries", {
          ...vehiclePath(vehicleId),
          body: payload,
        }),
      ),
    onSuccess: refresh,
  });
}

export function useDeleteServiceEntry(vehicleId: string) {
  const refresh = useRefreshServiceBook(vehicleId);
  return useMutation({
    mutationFn: (entryId: string) =>
      callApiWithoutContent(() =>
        apiClient.DELETE("/api/v1/vehicles/{vehicle_id}/service-book/entries/{entry_id}", {
          params: { path: { vehicle_id: vehicleId, entry_id: entryId } },
          parseAs: "text",
        }),
      ),
    onSuccess: refresh,
  });
}

export function useSetMaintenanceReminders(vehicleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean): Promise<ServiceBook> =>
      callApi(() =>
        apiClient.PUT("/api/v1/vehicles/{vehicle_id}/service-book/reminders", {
          ...vehiclePath(vehicleId),
          body: { enabled },
        }),
      ),
    onSuccess: (book) => queryClient.setQueryData(serviceBookKeys.vehicle(vehicleId), book),
  });
}

async function downloadServiceBookPdf(vehicleId: string, fallbackFileName: string): Promise<void> {
  let result;
  try {
    result = await apiClient.GET("/api/v1/vehicles/{vehicle_id}/service-book/pdf", {
      ...vehiclePath(vehicleId),
      parseAs: "blob",
    });
  } catch (cause) {
    throw toNetworkError(cause);
  }
  const { data, error, response } = result;
  if (!response.ok || !(data instanceof Blob)) {
    throw toApiError(error, response.status);
  }
  const fileName = fileNameFromDisposition(
    response.headers.get("Content-Disposition"),
    fallbackFileName,
  );
  saveBlob(data, fileName);
}

export function useDownloadServiceBookPdf(vehicleId: string) {
  return useMutation({
    mutationFn: (fallbackFileName: string) => downloadServiceBookPdf(vehicleId, fallbackFileName),
  });
}

export function useStaffVehicleHistory(workshopId: string, orderId: string) {
  return useQuery({
    queryKey: serviceBookKeys.staffHistory(workshopId, orderId),
    queryFn: (): Promise<StaffVehicleHistory> =>
      callApi(() =>
        apiClient.GET("/api/v1/workshops/{workshop_id}/orders/{order_id}/vehicle-history", {
          params: { path: { workshop_id: workshopId, order_id: orderId } },
        }),
      ),
  });
}
