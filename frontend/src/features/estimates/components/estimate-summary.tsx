import { useTranslations } from "next-intl";

import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useFormatQuantity } from "@/hooks/use-format-quantity";
import type { EstimateItem, StaffEstimateItem } from "@/lib/api/types";
import { formatCurrency, formatNumber } from "@/lib/format";

export type EstimateTotalsValues = {
  laborNet: string;
  partsNet: string;
  totalNet: string;
  totalVat: string;
  totalGross: string;
};

export function totalsOf(estimate: {
  labor_net: string;
  parts_net: string;
  total_net: string;
  total_vat: string;
  total_gross: string;
}): EstimateTotalsValues {
  return {
    laborNet: estimate.labor_net,
    partsNet: estimate.parts_net,
    totalNet: estimate.total_net,
    totalVat: estimate.total_vat,
    totalGross: estimate.total_gross,
  };
}

export function EstimateTotals({ totals }: { totals: EstimateTotalsValues }) {
  const t = useTranslations("estimates.totals");
  const rows = [
    { label: t("laborNet"), value: totals.laborNet },
    { label: t("partsNet"), value: totals.partsNet },
    { label: t("totalNet"), value: totals.totalNet },
    { label: t("totalVat"), value: totals.totalVat },
  ];
  return (
    <dl className="grid gap-1 text-sm sm:min-w-64 sm:justify-self-end">
      {rows.map((row) => (
        <div key={row.label} className="flex justify-between gap-6">
          <dt className="text-muted-foreground">{row.label}</dt>
          <dd className="tabular-nums">{formatCurrency(row.value)}</dd>
        </div>
      ))}
      <div className="flex justify-between gap-6 border-t pt-1 text-base font-semibold">
        <dt>{t("totalGross")}</dt>
        <dd className="tabular-nums">{formatCurrency(totals.totalGross)}</dd>
      </div>
    </dl>
  );
}

function hasStock(item: EstimateItem | StaffEstimateItem): item is StaffEstimateItem {
  return "stock_quantity" in item;
}

export function EstimateItemsTable({
  items,
  caption,
  showStock = false,
}: {
  items: readonly (EstimateItem | StaffEstimateItem)[];
  caption: string;
  showStock?: boolean;
}) {
  const t = useTranslations("estimates");
  const formatQuantity = useFormatQuantity();
  const sorted = [...items].sort((first, second) => first.position - second.position);

  return (
    <div className="relative overflow-x-auto">
      <Table stacked>
        <TableCaption className="sr-only">{caption}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{t("columns.item")}</TableHead>
            <TableHead scope="col">{t("columns.quantity")}</TableHead>
            <TableHead scope="col">{t("columns.unitPriceNet")}</TableHead>
            <TableHead scope="col">{t("columns.vat")}</TableHead>
            <TableHead scope="col">{t("columns.grossAmount")}</TableHead>
            {showStock ? <TableHead scope="col">{t("columns.stock")}</TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {sorted.map((item) => (
            <TableRow key={item.id}>
              <TableCell className="min-w-48 whitespace-normal max-lg:text-left">
                <span className="font-medium">{item.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {t(`itemTypes.${item.type}`)}
                </span>
              </TableCell>
              <TableCell label={t("columns.quantity")} className="tabular-nums">
                {formatQuantity(item.quantity, item.unit)}
              </TableCell>
              <TableCell label={t("columns.unitPriceNet")} className="tabular-nums">
                {formatCurrency(item.unit_price_net)}
              </TableCell>
              <TableCell label={t("columns.vat")} className="tabular-nums">
                {t("vatRate", { rate: formatNumber(item.vat_rate) })}
              </TableCell>
              <TableCell label={t("columns.grossAmount")} className="font-medium tabular-nums">
                {formatCurrency(item.gross_amount)}
              </TableCell>
              {showStock ? (
                <TableCell label={t("columns.stock")} className="tabular-nums">
                  {hasStock(item) && item.stock_quantity !== null
                    ? formatQuantity(item.stock_quantity, item.unit)
                    : "–"}
                </TableCell>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
