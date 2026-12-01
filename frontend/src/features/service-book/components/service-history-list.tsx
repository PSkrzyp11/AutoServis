import { BookOpenIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { ConfirmButton } from "@/components/confirm-button";
import { EmptyState } from "@/components/empty-state";
import { recordDate, recordKey, recordMileage } from "@/features/service-book/maintenance-plan";
import { useFormatQuantity } from "@/hooks/use-format-quantity";
import { Link } from "@/i18n/navigation";
import type {
  MaintenanceKind,
  OwnEntryRecord,
  ServiceHistoryRecord,
  WorkshopOrderRecord,
} from "@/lib/api/types";
import { formatCurrency, formatDate, formatNumber } from "@/lib/format";

export type OrderLinkTarget = "client" | "staff";

function RecordHeader({ title, record }: { title: string; record: ServiceHistoryRecord }) {
  const t = useTranslations("serviceBook");
  const mileage = recordMileage(record);
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h3 className="font-medium">
        <time dateTime={recordDate(record)}>{formatDate(recordDate(record))}</time> · {title}
      </h3>
      {mileage === null ? null : (
        <span className="text-muted-foreground tabular-nums">
          {t("mileageAt", { km: formatNumber(mileage) })}
        </span>
      )}
    </div>
  );
}

function CountsAs({ kind }: { kind: MaintenanceKind | null }) {
  const t = useTranslations();
  if (kind === null) {
    return null;
  }
  return (
    <p className="text-muted-foreground">
      {t("serviceBook.countsAs", { kind: t(`maintenanceKind.${kind}`) })}
    </p>
  );
}

export function WorkshopOrderItem({
  record,
  linkTarget,
}: {
  record: WorkshopOrderRecord;
  linkTarget: OrderLinkTarget;
}) {
  const t = useTranslations("serviceBook");
  const formatQuantity = useFormatQuantity();
  const { invoice } = record;
  const href =
    linkTarget === "client"
      ? { pathname: "/orders/[orderId]" as const, params: { orderId: record.order_id } }
      : { pathname: "/panel/orders/[orderId]" as const, params: { orderId: record.order_id } };

  return (
    <div className="grid gap-1 text-sm">
      <RecordHeader title={record.service_name} record={record} />
      <p>{t("workshopOrder", { workshop: record.workshop_name, number: record.order_number })}</p>
      <CountsAs kind={record.maintenance_kind} />
      {record.diagnosis ? (
        <p className="whitespace-pre-line text-muted-foreground">{record.diagnosis}</p>
      ) : null}
      {invoice ? (
        <details className="mt-1">
          <summary className="cursor-pointer underline-offset-4 hover:underline">
            {t("invoice", { number: invoice.number, total: formatCurrency(invoice.total_gross) })}
          </summary>
          <p className="mt-1 text-muted-foreground">
            {t("invoiceItems", { count: invoice.items.length })}
          </p>
          <ul className="mt-1 grid gap-1 pl-4">
            {invoice.items.map((item, index) => (
              <li key={`${item.name}-${index}`} className="list-disc">
                {item.name} – {formatQuantity(item.quantity, item.unit)}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      <Link
        href={href}
        className="justify-self-start text-sm underline underline-offset-4 hover:no-underline"
      >
        {t("openOrder")}
      </Link>
    </div>
  );
}

function OwnEntryItem({
  record,
  isDeleting,
  onDelete,
}: {
  record: OwnEntryRecord;
  isDeleting: boolean;
  onDelete?: (entryId: string) => void;
}) {
  const t = useTranslations();
  return (
    <div className="grid gap-1 text-sm">
      <RecordHeader title={record.description} record={record} />
      <p>
        {record.workshop_name
          ? t("serviceBook.ownEntryAt", { workshop: record.workshop_name })
          : t("serviceBook.ownEntry")}
      </p>
      <CountsAs kind={record.maintenance_kind} />
      {onDelete ? (
        <div className="mt-1">
          <ConfirmButton
            label={t("serviceBook.deleteEntry")}
            question={t("serviceBook.deleteQuestion", { description: record.description })}
            disabled={isDeleting}
            onConfirm={() => onDelete(record.id)}
          />
        </div>
      ) : null}
    </div>
  );
}

export function ServiceHistoryList({
  history,
  deletingEntryId,
  onDeleteEntry,
}: {
  history: readonly ServiceHistoryRecord[];
  deletingEntryId?: string | null;
  onDeleteEntry?: (entryId: string) => void;
}) {
  const t = useTranslations("serviceBook");
  if (history.length === 0) {
    return (
      <EmptyState
        icon={BookOpenIcon}
        title={t("historyEmpty")}
        description={t("historyEmptyHint")}
      />
    );
  }
  return (
    <ol className="grid gap-4" aria-label={t("historyLabel")}>
      {history.map((record) => (
        <li key={recordKey(record)} className="border-t pt-3 first:border-t-0 first:pt-0">
          {record.source === "WORKSHOP_ORDER" ? (
            <WorkshopOrderItem record={record} linkTarget="client" />
          ) : (
            <OwnEntryItem
              record={record}
              isDeleting={deletingEntryId === record.id}
              onDelete={onDeleteEntry}
            />
          )}
        </li>
      ))}
    </ol>
  );
}
