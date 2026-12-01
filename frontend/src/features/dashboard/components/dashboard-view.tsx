"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { StatusMessage } from "@/components/status-message";
import { DashboardContent } from "@/features/dashboard/components/dashboard-content";
import {
  DASHBOARD_FROM_PARAM,
  DASHBOARD_TO_PARAM,
  periodFromParams,
  periodQuery,
} from "@/features/dashboard/period";
import { usePanelWorkshop } from "@/features/workshop-panel/components/panel-shell";
import { useRouter } from "@/i18n/navigation";
import { todayKey } from "@/lib/day-keys";

export function DashboardView() {
  const t = useTranslations("dashboard");
  const { workshop, canManage } = usePanelWorkshop();
  const searchParams = useSearchParams();
  const router = useRouter();
  const [today] = useState(() => todayKey());

  if (!canManage) {
    return <StatusMessage tone="info" message={t("managerOnly")} />;
  }

  const period = periodFromParams(
    searchParams.get(DASHBOARD_FROM_PARAM),
    searchParams.get(DASHBOARD_TO_PARAM),
    today,
  );

  return (
    <DashboardContent
      workshopId={workshop.id}
      period={period}
      today={today}
      onPeriodChange={(next) =>
        router.replace(
          { pathname: "/panel/dashboard", query: periodQuery(next) },
          { scroll: false },
        )
      }
    />
  );
}
