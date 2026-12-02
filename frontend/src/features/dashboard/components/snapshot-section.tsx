import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";

import { SectionCard } from "@/components/section-card";
import { buttonVariants } from "@/components/ui/button";
import { BarList } from "@/features/dashboard/components/bar-list";
import { openOrdersTotal } from "@/features/dashboard/metrics";
import { ENABLED_FLAG, INVENTORY_BELOW_MINIMUM_PARAM } from "@/features/inventory/query-keys";
import { Link } from "@/i18n/navigation";
import type { WorkshopDashboard } from "@/lib/api/types";
import { formatCurrency, formatNumber } from "@/lib/format";

type StatLinkProps = {
  href: ComponentProps<typeof Link>["href"];
  label: string;
  value: number;
  detail?: string;
};

function StatLink({ href, label, value, detail }: StatLinkProps) {
  return (
    <li>
      <Link
        href={href}
        className="grid h-full content-start gap-1 rounded-lg border p-3 hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <span className="text-sm text-muted-foreground">{label}</span>
        <span className="text-2xl font-semibold">{formatNumber(value)}</span>
        {detail ? <span className="text-xs text-muted-foreground">{detail}</span> : null}
      </Link>
    </li>
  );
}

export function SnapshotSection({ dashboard }: { dashboard: WorkshopDashboard }) {
  const t = useTranslations();
  const { snapshot } = dashboard;

  return (
    <SectionCard title={t("dashboard.nowTitle")} description={t("dashboard.nowDescription")}>
      <ul className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        <StatLink
          href="/panel/calendar"
          label={t("dashboard.appointmentsToday")}
          value={snapshot.appointments_today}
        />
        <StatLink
          href="/panel/calendar"
          label={t("dashboard.appointmentsTomorrow")}
          value={snapshot.appointments_tomorrow}
        />
        <StatLink
          href="/panel/orders"
          label={t("dashboard.unassignedOrders")}
          value={snapshot.unassigned_open_orders}
        />
        <StatLink
          href="/panel/invoices"
          label={t("dashboard.unpaidInvoices")}
          value={snapshot.outstanding_count}
          detail={
            snapshot.outstanding_count > 0
              ? t("dashboard.unpaidAmount", { amount: formatCurrency(snapshot.outstanding_gross) })
              : undefined
          }
        />
        <StatLink
          href={{
            pathname: "/panel/inventory",
            query: { [INVENTORY_BELOW_MINIMUM_PARAM]: ENABLED_FLAG },
          }}
          label={t("dashboard.lowStock")}
          value={snapshot.low_stock_parts}
        />
      </ul>
      <div className="grid gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-medium">{t("dashboard.openOrdersTitle")}</h3>
          <span className="text-sm text-muted-foreground">
            {t("dashboard.openOrdersTotal", { count: openOrdersTotal(dashboard) })}
          </span>
        </div>
        <BarList
          label={t("dashboard.openOrdersTitle")}
          items={snapshot.open_orders_by_status.map((item) => ({
            key: item.status,
            label: t(`orderStatus.${item.status}`),
            value: item.count,
            valueText: formatNumber(item.count),
          }))}
        />
        <Link
          href="/panel/orders"
          className={buttonVariants({
            variant: "outline",
            size: "sm",
            className: "justify-self-start",
          })}
        >
          {t("dashboard.goToBoard")}
        </Link>
      </div>
    </SectionCard>
  );
}
