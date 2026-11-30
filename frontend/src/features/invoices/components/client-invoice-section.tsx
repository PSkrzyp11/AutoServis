"use client";

import { useTranslations } from "next-intl";

import { SectionCard } from "@/components/section-card";
import { StatusMessage } from "@/components/status-message";
import { useClientInvoice } from "@/features/invoices/api";
import {
  InvoiceDetails,
  InvoicePdfButton,
  InvoiceStatusBadge,
} from "@/features/invoices/components/invoice-parts";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";
import { Link } from "@/i18n/navigation";
import type { ClientOrderDetail } from "@/lib/api/types";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";

export function ClientInvoiceSection({ order }: { order: ClientOrderDetail }) {
  const t = useTranslations("invoices");
  const errorMessage = useApiErrorMessage();
  const summary = order.invoice;
  const invoice = useClientInvoice(order.id, summary !== null);

  if (summary === null) {
    return null;
  }

  return (
    <SectionCard title={t("title")}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{t("number", { number: summary.number })}</span>
        <InvoiceStatusBadge status={summary.status} />
        <span className="ml-auto text-lg font-semibold tabular-nums">
          {formatCurrency(summary.total_gross)}
        </span>
      </div>
      {summary.status === "PAID" && summary.paid_at ? (
        <StatusMessage
          tone="success"
          message={t("client.paidOn", { date: formatDateTime(summary.paid_at) })}
        />
      ) : (
        <StatusMessage
          tone="info"
          message={t("client.payAtWorkshop", { date: formatDate(summary.due_date) })}
        />
      )}
      <InvoicePdfButton target={{ kind: "client", orderId: order.id }} number={summary.number} />
      {invoice.isError ? (
        <StatusMessage tone="error" message={errorMessage(invoice.error)} />
      ) : null}
      {invoice.data ? (
        <details className="rounded-lg border">
          <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
            {t("showDetails")}
          </summary>
          <div className="border-t p-3">
            <InvoiceDetails invoice={invoice.data} />
          </div>
        </details>
      ) : null}
      <p className="text-sm text-muted-foreground">
        {t.rich("client.billingHint", {
          link: (chunks) => (
            <Link href="/account" className="underline underline-offset-4">
              {chunks}
            </Link>
          ),
        })}
      </p>
    </SectionCard>
  );
}
