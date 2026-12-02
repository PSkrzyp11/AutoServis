"use client";

import { FileDownIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { StatusMessage } from "@/components/status-message";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { type InvoiceTarget, useInvoicePdf } from "@/features/invoices/api";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";
import { useFormatQuantity } from "@/hooks/use-format-quantity";
import { ApiError } from "@/lib/api/errors";
import type { Invoice, InvoiceStatus } from "@/lib/api/types";
import { formatCurrency, formatDate, formatNumber } from "@/lib/format";

const PDF_NOT_READY = "INVOICE_PDF_NOT_READY";

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  const t = useTranslations("invoices.status");
  return <Badge variant={status === "PAID" ? "secondary" : "outline"}>{t(status)}</Badge>;
}

export function InvoicePdfButton({ target, number }: { target: InvoiceTarget; number: string }) {
  const t = useTranslations("invoices");
  const errorMessage = useApiErrorMessage();
  const pdf = useInvoicePdf(target);
  const notReady = pdf.error instanceof ApiError && pdf.error.code === PDF_NOT_READY;

  return (
    <div className="grid gap-2">
      <Button
        variant="outline"
        size="sm"
        className="justify-self-start"
        disabled={pdf.isPending}
        aria-label={t("downloadFor", { number })}
        onClick={() => pdf.mutate()}
      >
        <FileDownIcon aria-hidden="true" />
        {pdf.isPending ? t("preparing") : t("download")}
      </Button>
      {notReady ? <StatusMessage tone="info" message={t("pdfNotReady")} /> : null}
      {pdf.isError && !notReady ? (
        <StatusMessage tone="error" message={errorMessage(pdf.error)} />
      ) : null}
    </div>
  );
}

function Party({
  title,
  party,
  email,
}: {
  title: string;
  party: Invoice["seller"];
  email: string;
}) {
  const t = useTranslations("invoices");
  return (
    <div className="grid gap-0.5 text-sm">
      <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {title}
      </h4>
      <p className="font-medium">{party.name}</p>
      {party.street ? <p>{party.street}</p> : null}
      {party.postal_code || party.city ? (
        <p>
          {party.postal_code} {party.city}
        </p>
      ) : null}
      {party.tax_id ? <p>{t("taxId", { taxId: party.tax_id })}</p> : null}
      <p className="break-all text-muted-foreground">{email}</p>
    </div>
  );
}

export function InvoiceDetails({ invoice }: { invoice: Invoice }) {
  const t = useTranslations("invoices");
  const formatQuantity = useFormatQuantity();

  return (
    <div className="grid gap-4">
      <dl className="grid gap-2 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-muted-foreground">{t("issueDate")}</dt>
          <dd>{formatDate(invoice.issue_date)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t("saleDate")}</dt>
          <dd>{formatDate(invoice.sale_date)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t("dueDate")}</dt>
          <dd>{formatDate(invoice.due_date)}</dd>
        </div>
      </dl>
      <div className="grid gap-4 sm:grid-cols-2">
        <Party title={t("seller")} party={invoice.seller} email={invoice.seller_email} />
        <Party title={t("buyer")} party={invoice.buyer} email={invoice.buyer_email} />
      </div>
      <div className="relative overflow-x-auto">
        <Table stacked>
          <TableCaption className="sr-only">
            {t("itemsCaption", { number: invoice.number })}
          </TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t("columns.item")}</TableHead>
              <TableHead scope="col">{t("columns.quantity")}</TableHead>
              <TableHead scope="col">{t("columns.unitPriceNet")}</TableHead>
              <TableHead scope="col">{t("columns.vat")}</TableHead>
              <TableHead scope="col">{t("columns.gross")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {invoice.items.map((item) => (
              <TableRow key={item.id}>
                <TableCell className="min-w-48 whitespace-normal">{item.name}</TableCell>
                <TableCell label={t("columns.quantity")} className="tabular-nums">
                  {formatQuantity(item.quantity, item.unit)}
                </TableCell>
                <TableCell label={t("columns.unitPriceNet")} className="tabular-nums">
                  {formatCurrency(item.unit_price_net)}
                </TableCell>
                <TableCell label={t("columns.vat")} className="tabular-nums">
                  {t("vatRate", { rate: formatNumber(item.vat_rate) })}
                </TableCell>
                <TableCell label={t("columns.gross")} className="font-medium tabular-nums">
                  {formatCurrency(item.gross_amount)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            {invoice.vat_summary.map((row) => (
              <TableRow key={row.vat_rate}>
                <TableCell colSpan={3} className="whitespace-normal">
                  {t("vatSummary", {
                    rate: formatNumber(row.vat_rate),
                    net: formatCurrency(row.net_amount),
                  })}
                </TableCell>
                <TableCell label={t("columns.vat")} className="tabular-nums">
                  {formatCurrency(row.vat_amount)}
                </TableCell>
                <TableCell label={t("columns.gross")} className="tabular-nums">
                  {formatCurrency(row.gross_amount)}
                </TableCell>
              </TableRow>
            ))}
          </TableFooter>
        </Table>
      </div>
      <dl className="grid gap-1 text-sm sm:min-w-64 sm:justify-self-end">
        <div className="flex justify-between gap-6">
          <dt className="text-muted-foreground">{t("totalNet")}</dt>
          <dd className="tabular-nums">{formatCurrency(invoice.total_net)}</dd>
        </div>
        <div className="flex justify-between gap-6">
          <dt className="text-muted-foreground">{t("totalVat")}</dt>
          <dd className="tabular-nums">{formatCurrency(invoice.total_vat)}</dd>
        </div>
        <div className="flex justify-between gap-6 border-t pt-1 text-base font-semibold">
          <dt>{t("totalGross")}</dt>
          <dd className="tabular-nums">{formatCurrency(invoice.total_gross)}</dd>
        </div>
      </dl>
    </div>
  );
}
