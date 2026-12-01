import type { DashboardPeriodMetrics, WorkshopDashboard } from "@/lib/api/types";

export type Trend = "up" | "down" | "flat";
export type Tone = "good" | "bad" | "neutral";
export type MetricFormat = "currency" | "count" | "hours" | "rate";

export type KpiKey =
  "invoiced" | "paid" | "completedOrders" | "repairTime" | "acceptance" | "noShow";

export type KpiDelta = {
  kind: "relative" | "points";
  value: number;
  trend: Trend;
  tone: Tone;
};

export type Kpi = {
  key: KpiKey;
  format: MetricFormat;
  current: number | null;
  previous: number | null;
  delta: KpiDelta | null;
};

type KpiDefinition = {
  key: KpiKey;
  format: MetricFormat;
  higherIsBetter: boolean;
  read: (metrics: DashboardPeriodMetrics) => number | null;
};

const PERCENT_POINTS = 100;

const KPI_DEFINITIONS: readonly KpiDefinition[] = [
  {
    key: "invoiced",
    format: "currency",
    higherIsBetter: true,
    read: (metrics) => Number(metrics.revenue.invoiced_gross),
  },
  {
    key: "paid",
    format: "currency",
    higherIsBetter: true,
    read: (metrics) => Number(metrics.revenue.paid_gross),
  },
  {
    key: "completedOrders",
    format: "count",
    higherIsBetter: true,
    read: (metrics) => metrics.orders.completed,
  },
  {
    key: "repairTime",
    format: "hours",
    higherIsBetter: false,
    read: (metrics) => metrics.orders.average_repair_hours,
  },
  {
    key: "acceptance",
    format: "rate",
    higherIsBetter: true,
    read: (metrics) => metrics.estimates.acceptance_rate,
  },
  {
    key: "noShow",
    format: "rate",
    higherIsBetter: false,
    read: (metrics) => metrics.appointments.no_show_rate,
  },
];

export function trendOf(current: number, previous: number): Trend {
  if (current > previous) {
    return "up";
  }
  return current < previous ? "down" : "flat";
}

export function toneOf(trend: Trend, higherIsBetter: boolean): Tone {
  if (trend === "flat") {
    return "neutral";
  }
  return (trend === "up") === higherIsBetter ? "good" : "bad";
}

export function deltaOf(
  format: MetricFormat,
  current: number | null,
  previous: number | null,
  higherIsBetter: boolean,
): KpiDelta | null {
  if (current === null || previous === null) {
    return null;
  }
  const trend = trendOf(current, previous);
  const tone = toneOf(trend, higherIsBetter);
  if (format === "rate") {
    return { kind: "points", value: (current - previous) * PERCENT_POINTS, trend, tone };
  }
  if (previous === 0) {
    return null;
  }
  return { kind: "relative", value: (current - previous) / previous, trend, tone };
}

export function kpisOf(dashboard: WorkshopDashboard): Kpi[] {
  return KPI_DEFINITIONS.map((definition) => {
    const current = definition.read(dashboard.current);
    const previous = definition.read(dashboard.previous);
    return {
      key: definition.key,
      format: definition.format,
      current,
      previous,
      delta: deltaOf(definition.format, current, previous, definition.higherIsBetter),
    };
  });
}

export function openOrdersTotal(dashboard: WorkshopDashboard): number {
  return dashboard.snapshot.open_orders_by_status.reduce((total, item) => total + item.count, 0);
}
