import { useTranslations } from "next-intl";

import { SectionCard } from "@/components/section-card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { BarList } from "@/features/dashboard/components/bar-list";
import type { WorkshopDashboard } from "@/lib/api/types";
import { formatCurrency, formatNumber } from "@/lib/format";

export function TopServicesCard({ dashboard }: { dashboard: WorkshopDashboard }) {
  const t = useTranslations("dashboard");
  return (
    <SectionCard title={t("topServicesTitle")} description={t("topServicesDescription")}>
      {dashboard.top_services.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("topServicesEmpty")}</p>
      ) : (
        <BarList
          label={t("topServicesTitle")}
          items={dashboard.top_services.map((service) => ({
            key: service.service_type_id,
            label: service.name,
            value: service.completed_orders,
            valueText: t("serviceOrders", { count: service.completed_orders }),
            detail: t("serviceRevenue", { amount: formatCurrency(service.invoiced_gross) }),
          }))}
        />
      )}
    </SectionCard>
  );
}

export function MechanicsCard({ dashboard }: { dashboard: WorkshopDashboard }) {
  const t = useTranslations("dashboard");
  return (
    <SectionCard title={t("mechanicsTitle")} description={t("mechanicsDescription")}>
      {dashboard.mechanics.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("mechanicsEmpty")}</p>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t("mechanic")}</TableHead>
                <TableHead scope="col" className="text-right">
                  {t("openNow")}
                </TableHead>
                <TableHead scope="col" className="text-right">
                  {t("completedInPeriod")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {dashboard.mechanics.map((mechanic) => (
                <TableRow key={mechanic.mechanic_id}>
                  <TableCell className="font-medium whitespace-normal">
                    {mechanic.full_name}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatNumber(mechanic.open_orders)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatNumber(mechanic.completed_orders)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </SectionCard>
  );
}
