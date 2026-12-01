"use client";

import { useTranslations } from "next-intl";

import { SectionCard } from "@/components/section-card";
import { StatusMessage } from "@/components/status-message";
import { useStaffVehicleHistory } from "@/features/service-book/api";
import { WorkshopOrderItem } from "@/features/service-book/components/service-history-list";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";

export function StaffVehicleHistoryCard({
  workshopId,
  orderId,
}: {
  workshopId: string;
  orderId: string;
}) {
  const t = useTranslations();
  const errorMessage = useApiErrorMessage();
  const history = useStaffVehicleHistory(workshopId, orderId);

  return (
    <SectionCard title={t("vehicleHistory.title")} description={t("vehicleHistory.description")}>
      {history.isError ? (
        <StatusMessage tone="error" message={errorMessage(history.error)} />
      ) : null}
      {history.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("common.loading")}
        </p>
      ) : null}
      {history.data?.orders.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("vehicleHistory.empty")}</p>
      ) : null}
      {history.data && history.data.orders.length > 0 ? (
        <ol className="grid gap-4" aria-label={t("vehicleHistory.title")}>
          {history.data.orders.map((record) => (
            <li key={record.order_id} className="border-t pt-3 first:border-t-0 first:pt-0">
              <WorkshopOrderItem record={record} linkTarget="staff" />
            </li>
          ))}
        </ol>
      ) : null}
    </SectionCard>
  );
}
