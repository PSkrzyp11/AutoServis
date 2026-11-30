"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";

import { ConfirmButton } from "@/components/confirm-button";
import { SelectField } from "@/components/native-select";
import { SectionCard } from "@/components/section-card";
import { StatusMessage } from "@/components/status-message";
import { TextArea } from "@/components/text-area";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useIssueInvoice, useRecordPayment, useStaffInvoice } from "@/features/invoices/api";
import {
  InvoiceDetails,
  InvoicePdfButton,
  InvoiceStatusBadge,
} from "@/features/invoices/components/invoice-parts";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";
import { Link } from "@/i18n/navigation";
import {
  type OrderStatus,
  PAYMENT_METHODS,
  type PaymentMethod,
  type StaffInvoice,
  type StaffOrderDetail,
} from "@/lib/api/types";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";

const EARLY_INVOICE_STATUSES: readonly OrderStatus[] = ["WAITING_FOR_PARTS", "IN_PROGRESS"];
const PAYMENT_NOTE_MAX_LENGTH = 300;

function PaymentForm({ invoice, workshopId }: { invoice: StaffInvoice; workshopId: string }) {
  const t = useTranslations("invoices.payment");
  const errorMessage = useApiErrorMessage();
  const recordPayment = useRecordPayment(workshopId);
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [note, setNote] = useState("");
  const noteId = `payment-note-${invoice.id}`;

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = note.trim();
    recordPayment.mutate({
      invoiceId: invoice.id,
      payment: { method, note: trimmed === "" ? null : trimmed },
    });
  };

  return (
    <form method="post" noValidate className="grid gap-3 rounded-lg border p-3" onSubmit={onSubmit}>
      <h3 className="text-sm font-semibold">{t("title")}</h3>
      <SelectField
        id={`payment-method-${invoice.id}`}
        label={t("method")}
        value={method}
        onChange={(event) => {
          const selected = PAYMENT_METHODS.find((value) => value === event.target.value);
          if (selected) {
            setMethod(selected);
          }
        }}
      >
        {PAYMENT_METHODS.map((value) => (
          <option key={value} value={value}>
            {t(`methods.${value}`)}
          </option>
        ))}
      </SelectField>
      <div className="grid gap-2">
        <Label htmlFor={noteId}>{t("note")}</Label>
        <TextArea
          id={noteId}
          rows={2}
          maxLength={PAYMENT_NOTE_MAX_LENGTH}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
      {recordPayment.isError ? (
        <StatusMessage tone="error" message={errorMessage(recordPayment.error)} />
      ) : null}
      <Button type="submit" className="justify-self-start" disabled={recordPayment.isPending}>
        {t("submit", { total: formatCurrency(invoice.total_gross) })}
      </Button>
    </form>
  );
}

function PaidDetails({ invoice }: { invoice: StaffInvoice }) {
  const t = useTranslations("invoices.payment");
  if (invoice.paid_at === null || invoice.payment_method === null) {
    return null;
  }
  return (
    <div className="grid gap-1 text-sm">
      <p>
        {t("paidOn", {
          date: formatDateTime(invoice.paid_at),
          method: t(`methods.${invoice.payment_method}`),
        })}
      </p>
      {invoice.payment_recorded_by ? (
        <p className="text-muted-foreground">
          {t("recordedBy", { name: invoice.payment_recorded_by.full_name })}
        </p>
      ) : null}
      {invoice.payment_note ? <p className="whitespace-pre-line">{invoice.payment_note}</p> : null}
    </div>
  );
}

function IssueInvoice({ order, workshopId }: { order: StaffOrderDetail; workshopId: string }) {
  const t = useTranslations("invoices.staff");
  const errorMessage = useApiErrorMessage();
  const issueInvoice = useIssueInvoice(workshopId, order.id);
  return (
    <div className="grid gap-2">
      <p className="text-sm text-muted-foreground">{t("issueEarlyHint")}</p>
      {issueInvoice.isError ? (
        <StatusMessage tone="error" message={errorMessage(issueInvoice.error)} />
      ) : null}
      <ConfirmButton
        label={t("issueNow")}
        question={t("issueQuestion", { number: order.number })}
        confirmLabel={t("confirmIssue")}
        triggerVariant="default"
        confirmVariant="default"
        disabled={issueInvoice.isPending}
        onConfirm={() => issueInvoice.mutate()}
      />
    </div>
  );
}

export function StaffInvoiceCard({
  order,
  workshopId,
  canManage,
}: {
  order: StaffOrderDetail;
  workshopId: string;
  canManage: boolean;
}) {
  const t = useTranslations("invoices");
  const errorMessage = useApiErrorMessage();
  const summary = order.invoice;
  const invoice = useStaffInvoice(workshopId, summary?.id ?? null);

  if (summary === null) {
    if (order.status === "CANCELLED") {
      return null;
    }
    return (
      <SectionCard title={t("title")}>
        {canManage && EARLY_INVOICE_STATUSES.includes(order.status) ? (
          <IssueInvoice order={order} workshopId={workshopId} />
        ) : (
          <p className="text-sm text-muted-foreground">{t("staff.automatic")}</p>
        )}
      </SectionCard>
    );
  }

  return (
    <SectionCard title={t("title")}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{summary.number}</span>
        <InvoiceStatusBadge status={summary.status} />
      </div>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <div>
          <dt className="text-muted-foreground">{t("totalGross")}</dt>
          <dd className="font-semibold tabular-nums">{formatCurrency(summary.total_gross)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t("dueDate")}</dt>
          <dd>{formatDate(summary.due_date)}</dd>
        </div>
      </dl>
      <InvoicePdfButton
        target={{ kind: "staff", workshopId, invoiceId: summary.id }}
        number={summary.number}
      />
      {invoice.isError ? (
        <StatusMessage tone="error" message={errorMessage(invoice.error)} />
      ) : null}
      {invoice.data ? (
        <>
          <p className="text-xs text-muted-foreground">
            {invoice.data.issued_by
              ? t("staff.issuedBy", { name: invoice.data.issued_by.full_name })
              : t("staff.issuedAutomatically")}
          </p>
          {invoice.data.status === "PAID" ? <PaidDetails invoice={invoice.data} /> : null}
          {invoice.data.status === "ISSUED" && canManage ? (
            <PaymentForm invoice={invoice.data} workshopId={workshopId} />
          ) : null}
          {invoice.data.status === "ISSUED" && !canManage ? (
            <p className="text-sm text-muted-foreground">{t("staff.managerRecordsPayment")}</p>
          ) : null}
          <details className="rounded-lg border">
            <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
              {t("showDetails")}
            </summary>
            <div className="border-t p-3">
              <InvoiceDetails invoice={invoice.data} />
            </div>
          </details>
        </>
      ) : null}
      <Link href="/panel/invoices" className="text-sm underline underline-offset-4">
        {t("staff.allInvoices")}
      </Link>
    </SectionCard>
  );
}
