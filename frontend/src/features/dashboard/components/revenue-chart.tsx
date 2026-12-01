"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  type TooltipContentProps,
  XAxis,
  YAxis,
} from "recharts";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { WorkshopDashboard } from "@/lib/api/types";
import { utcDateOf } from "@/lib/day-keys";
import {
  formatCompactCurrency,
  formatCurrency,
  formatDate,
  formatDayMonth,
  formatLongDay,
} from "@/lib/format";

const CHART_HEIGHT_CLASS = "h-72";
const BAR_MAX_WIDTH = 24;
const BAR_GAP = 2;
const BAR_RADIUS: [number, number, number, number] = [4, 4, 0, 0];
const Y_AXIS_WIDTH = 76;
const TICK_GAP = 16;
const TICK_STYLE = { fill: "var(--muted-foreground)", fontSize: 12 };

type SeriesKey = "invoiced" | "paid";

type RevenueDatum = {
  periodStart: string;
  invoiced: number;
  paid: number;
};

const SERIES: readonly { key: SeriesKey; colorClass: string; fill: string }[] = [
  { key: "invoiced", colorClass: "bg-chart-1", fill: "var(--chart-1)" },
  { key: "paid", colorClass: "bg-chart-2", fill: "var(--chart-2)" },
];

function toData(dashboard: WorkshopDashboard): RevenueDatum[] {
  return dashboard.revenue_series.map((point) => ({
    periodStart: point.period_start,
    invoiced: Number(point.invoiced_gross),
    paid: Number(point.paid_gross),
  }));
}

function RevenueTooltip({
  active,
  label,
  data,
  describe,
  seriesName,
}: {
  active: boolean;
  label: string | number | undefined;
  data: readonly RevenueDatum[];
  describe: (periodStart: string) => string;
  seriesName: (key: SeriesKey) => string;
}) {
  const datum = data.find((item) => item.periodStart === label);
  if (!active || datum === undefined) {
    return null;
  }
  return (
    <div className="grid gap-1.5 rounded-md border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-sm">
      <p className="text-xs text-muted-foreground first-letter:uppercase">
        {describe(datum.periodStart)}
      </p>
      {SERIES.map((series) => (
        <p key={series.key} className="flex items-center gap-2">
          <span aria-hidden="true" className={`h-0.5 w-3 rounded-full ${series.colorClass}`} />
          <span className="font-semibold tabular-nums">{formatCurrency(datum[series.key])}</span>
          <span className="text-muted-foreground">{seriesName(series.key)}</span>
        </p>
      ))}
    </div>
  );
}

export function RevenueChart({ dashboard }: { dashboard: WorkshopDashboard }) {
  const t = useTranslations("dashboard");
  const captionId = useId();
  const data = toData(dashboard);
  const isWeekly = dashboard.granularity === "WEEK";
  const describe = (periodStart: string) =>
    isWeekly
      ? t("weekOf", { date: formatDate(periodStart) })
      : formatLongDay(utcDateOf(periodStart));
  const seriesName = (key: SeriesKey) =>
    key === "invoiced" ? t("invoicedSeries") : t("paidSeries");

  return (
    <figure className="grid gap-3" aria-labelledby={captionId}>
      <figcaption id={captionId} className="sr-only">
        {t("chartLabel", {
          from: formatDate(dashboard.period.from_date),
          to: formatDate(dashboard.period.to_date),
        })}
      </figcaption>
      <ul aria-label={t("legendLabel")} className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {SERIES.map((series) => (
          <li key={series.key} className="flex items-center gap-2">
            <span aria-hidden="true" className={`size-2.5 rounded-[2px] ${series.colorClass}`} />
            {seriesName(series.key)}
          </li>
        ))}
      </ul>
      <div aria-hidden="true" className={CHART_HEIGHT_CLASS}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
            barGap={BAR_GAP}
            barCategoryGap="20%"
            accessibilityLayer={false}
          >
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="periodStart"
              tickFormatter={(value: string) => formatDayMonth(utcDateOf(value))}
              tick={TICK_STYLE}
              tickLine={false}
              axisLine={{ stroke: "var(--chart-axis)" }}
              minTickGap={TICK_GAP}
            />
            <YAxis
              tickFormatter={(value: number) => formatCompactCurrency(value)}
              tick={TICK_STYLE}
              tickLine={false}
              axisLine={false}
              allowDecimals={false}
              width={Y_AXIS_WIDTH}
            />
            <Tooltip
              cursor={{ fill: "var(--chart-cursor)" }}
              isAnimationActive={false}
              content={(props: TooltipContentProps) => (
                <RevenueTooltip
                  active={props.active}
                  label={props.label}
                  data={data}
                  describe={describe}
                  seriesName={seriesName}
                />
              )}
            />
            {SERIES.map((series) => (
              <Bar
                key={series.key}
                dataKey={series.key}
                name={seriesName(series.key)}
                fill={series.fill}
                radius={BAR_RADIUS}
                maxBarSize={BAR_MAX_WIDTH}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer underline-offset-4 hover:underline">
          {t("showTable")}
        </summary>
        <div className="mt-2 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{isWeekly ? t("tableWeek") : t("tableDay")}</TableHead>
                <TableHead scope="col" className="text-right">
                  {t("invoicedSeries")}
                </TableHead>
                <TableHead scope="col" className="text-right">
                  {t("paidSeries")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((datum) => (
                <TableRow key={datum.periodStart}>
                  <TableCell>{formatDate(datum.periodStart)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatCurrency(datum.invoiced)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatCurrency(datum.paid)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </details>
    </figure>
  );
}
