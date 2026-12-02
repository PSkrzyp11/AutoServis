import { ArrowDownRightIcon, ArrowUpRightIcon, MinusIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  type Kpi,
  type KpiDelta,
  kpisOf,
  type Tone,
  type Trend,
} from "@/features/dashboard/metrics";
import type { WorkshopDashboard } from "@/lib/api/types";
import {
  formatCurrency,
  formatNumber,
  formatPercent,
  formatSignedNumber,
  formatSignedPercent,
} from "@/lib/format";
import { cn } from "@/lib/utils";

const TONE_CLASS_NAMES: Record<Tone, string> = {
  good: "text-success",
  bad: "text-destructive",
  neutral: "text-muted-foreground",
};

const TREND_ICONS: Record<Trend, typeof ArrowUpRightIcon> = {
  up: ArrowUpRightIcon,
  down: ArrowDownRightIcon,
  flat: MinusIcon,
};

function useKpiValue(): (kpi: Kpi) => string {
  const t = useTranslations("dashboard");
  return ({ format, current }) => {
    if (current === null) {
      return t("noValue");
    }
    switch (format) {
      case "currency":
        return formatCurrency(current);
      case "count":
        return formatNumber(current);
      case "hours":
        return t("hoursValue", { hours: formatNumber(current) });
      case "rate":
        return formatPercent(current);
    }
  };
}

function useKpiDetail(dashboard: WorkshopDashboard): (kpi: Kpi) => string | null {
  const t = useTranslations("dashboard");
  const { revenue, orders, estimates, appointments } = dashboard.current;
  return ({ key }) => {
    switch (key) {
      case "invoiced":
        return t("kpiDetails.invoiced", { count: revenue.invoice_count });
      case "completedOrders":
        return t("kpiDetails.completedOrders", { cancelled: orders.cancelled });
      case "repairTime":
        return orders.median_repair_hours === null
          ? null
          : t("kpiDetails.repairTime", {
              median: t("hoursValue", { hours: formatNumber(orders.median_repair_hours) }),
            });
      case "acceptance": {
        const decided = estimates.accepted + estimates.rejected;
        return decided === 0
          ? null
          : t("kpiDetails.acceptance", { accepted: estimates.accepted, decided });
      }
      case "noShow":
        return appointments.finished === 0
          ? null
          : t("kpiDetails.noShow", {
              missed: appointments.no_show,
              finished: appointments.finished,
            });
      case "paid":
        return null;
    }
  };
}

function DeltaLine({ delta }: { delta: KpiDelta | null }) {
  const t = useTranslations("dashboard");
  if (delta === null) {
    return <p className="text-sm text-muted-foreground">{t("noComparison")}</p>;
  }
  const Icon = TREND_ICONS[delta.trend];
  const change =
    delta.kind === "points"
      ? t("pointsValue", { value: formatSignedNumber(delta.value) })
      : formatSignedPercent(delta.value);
  return (
    <p className={cn("flex items-center gap-1 text-sm font-medium", TONE_CLASS_NAMES[delta.tone])}>
      <Icon aria-hidden="true" className="size-4" />
      <span className="sr-only">{t(`trend.${delta.trend}`)} </span>
      {change}
      <span className="sr-only"> {t("vsPrevious")}</span>
    </p>
  );
}

export function KpiGrid({ dashboard }: { dashboard: WorkshopDashboard }) {
  const t = useTranslations("dashboard");
  const valueOf = useKpiValue();
  const detailOf = useKpiDetail(dashboard);

  return (
    <ul
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 3xl:grid-cols-6"
      aria-label={t("kpiLabel")}
    >
      {kpisOf(dashboard).map((kpi) => {
        const detail = detailOf(kpi);
        return (
          <li key={kpi.key} className="grid content-start gap-1 rounded-lg border p-4">
            <p className="text-sm text-muted-foreground">{t(`kpi.${kpi.key}`)}</p>
            <p className="text-2xl font-semibold">{valueOf(kpi)}</p>
            <DeltaLine delta={kpi.delta} />
            {detail ? <p className="text-xs text-muted-foreground">{detail}</p> : null}
          </li>
        );
      })}
    </ul>
  );
}
