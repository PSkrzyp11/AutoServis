"use client";

import { useTranslations } from "next-intl";

import { SectionCard } from "@/components/section-card";
import { StatusMessage } from "@/components/status-message";
import { useWorkshopDashboard } from "@/features/dashboard/api";
import { KpiGrid } from "@/features/dashboard/components/kpi-grid";
import { PeriodPicker } from "@/features/dashboard/components/period-picker";
import { RevenueChart } from "@/features/dashboard/components/revenue-chart";
import { SnapshotSection } from "@/features/dashboard/components/snapshot-section";
import { MechanicsCard, TopServicesCard } from "@/features/dashboard/components/workshop-results";
import type { DashboardPeriod } from "@/features/dashboard/period";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";
import type { DayKey } from "@/lib/day-keys";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

const PERIOD_TITLE_ID = "dashboard-period-title";

type DashboardContentProps = {
  workshopId: string;
  period: DashboardPeriod;
  today: DayKey;
  onPeriodChange: (period: DashboardPeriod) => void;
};

export function DashboardContent({
  workshopId,
  period,
  today,
  onPeriodChange,
}: DashboardContentProps) {
  const t = useTranslations();
  const errorMessage = useApiErrorMessage();
  const dashboard = useWorkshopDashboard(workshopId, period);
  const data = dashboard.data;
  const isRefreshing = dashboard.isFetching && dashboard.isPlaceholderData;

  return (
    <div className="grid gap-6">
      {dashboard.isError ? (
        <StatusMessage tone="error" message={errorMessage(dashboard.error)} />
      ) : null}
      {dashboard.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("common.loading")}
        </p>
      ) : null}
      {data ? <SnapshotSection dashboard={data} /> : null}
      <section aria-labelledby={PERIOD_TITLE_ID} className="grid gap-4">
        <div className="grid gap-1">
          <h2 id={PERIOD_TITLE_ID} className="text-lg font-semibold">
            {t("dashboard.periodTitle")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("dashboard.periodDescription")}</p>
        </div>
        <PeriodPicker
          key={`${period.from}-${period.to}`}
          period={period}
          today={today}
          onChange={onPeriodChange}
        />
        {isRefreshing ? (
          <p role="status" className="sr-only">
            {t("dashboard.refreshing")}
          </p>
        ) : null}
        {data ? (
          <div
            className={cn("grid gap-6 transition-opacity", isRefreshing ? "opacity-60" : null)}
            aria-busy={isRefreshing}
          >
            <p className="text-sm text-muted-foreground">
              {t("dashboard.periodComparison", {
                from: formatDate(data.period.from_date),
                to: formatDate(data.period.to_date),
                previousFrom: formatDate(data.previous_period.from_date),
                previousTo: formatDate(data.previous_period.to_date),
              })}
            </p>
            <KpiGrid dashboard={data} />
            <SectionCard
              title={t("dashboard.revenueTitle")}
              description={
                data.granularity === "WEEK"
                  ? t("dashboard.revenueDescriptionWeek")
                  : t("dashboard.revenueDescriptionDay")
              }
            >
              <RevenueChart dashboard={data} />
            </SectionCard>
            <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
              <TopServicesCard dashboard={data} />
              <MechanicsCard dashboard={data} />
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
