import { useTranslations } from "next-intl";

import { OrderStatusBadge } from "@/features/orders/components/order-status-badge";
import type { OrderStatus } from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";

type HistoryEntry = {
  from_status: OrderStatus | null;
  to_status: OrderStatus;
  changed_at: string;
  note?: string | null;
  changed_by?: { full_name: string } | null;
};

export function OrderHistory({ entries }: { entries: readonly HistoryEntry[] }) {
  const t = useTranslations("orderHistory");
  return (
    <ol className="grid gap-3 border-l pl-4" aria-label={t("label")}>
      {[...entries].reverse().map((entry) => (
        <li key={`${entry.to_status}-${entry.changed_at}`} className="relative grid gap-1 text-sm">
          <span
            aria-hidden="true"
            className="absolute top-1.5 -left-[1.3rem] size-2.5 rounded-full border-2 border-background bg-primary"
          />
          <div className="flex flex-wrap items-center gap-2">
            <OrderStatusBadge status={entry.to_status} />
            <time dateTime={entry.changed_at} className="text-muted-foreground">
              {formatDateTime(entry.changed_at)}
            </time>
          </div>
          {entry.from_status === null ? <span>{t("opened")}</span> : null}
          {entry.changed_by ? (
            <span className="text-muted-foreground">
              {t("changedBy", { name: entry.changed_by.full_name })}
            </span>
          ) : null}
          {entry.note ? <p className="whitespace-pre-line">{entry.note}</p> : null}
        </li>
      ))}
    </ol>
  );
}
