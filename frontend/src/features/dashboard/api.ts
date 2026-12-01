import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { DashboardPeriod } from "@/features/dashboard/period";
import { orderKeys } from "@/features/orders/query-keys";
import { callApi } from "@/lib/api/call";
import { apiClient } from "@/lib/api/client";
import type { WorkshopDashboard } from "@/lib/api/types";

export const dashboardKeys = {
  workshop: (workshopId: string, period: DashboardPeriod) =>
    [...orderKeys.all, "dashboard", workshopId, period.from, period.to] as const,
};

export function useWorkshopDashboard(workshopId: string, period: DashboardPeriod) {
  return useQuery({
    queryKey: dashboardKeys.workshop(workshopId, period),
    placeholderData: keepPreviousData,
    queryFn: (): Promise<WorkshopDashboard> =>
      callApi(() =>
        apiClient.GET("/api/v1/workshops/{workshop_id}/dashboard", {
          params: {
            path: { workshop_id: workshopId },
            query: { from_date: period.from, to_date: period.to },
          },
        }),
      ),
  });
}
