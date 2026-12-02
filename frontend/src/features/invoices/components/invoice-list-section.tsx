"use client";

import { ReceiptTextIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { FormField } from "@/components/form-field";
import { LoadingState } from "@/components/loading-state";
import { SelectField } from "@/components/native-select";
import { SectionCard } from "@/components/section-card";
import { StatusMessage } from "@/components/status-message";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { INVOICE_LIST_PAGE_SIZE, useInvoiceList } from "@/features/invoices/api";
import { InvoiceStatusBadge } from "@/features/invoices/components/invoice-parts";
import { usePanelWorkshop } from "@/features/workshop-panel/components/panel-shell";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { Link } from "@/i18n/navigation";
import { INVOICE_STATUSES, type InvoiceStatus } from "@/lib/api/types";
import { formatCurrency, formatDate } from "@/lib/format";

const SEARCH_DEBOUNCE_MS = 300;
const ALL_STATUSES = "";

function toStatus(value: string): InvoiceStatus | null {
  return INVOICE_STATUSES.find((status) => status === value) ?? null;
}

export function InvoiceListSection() {
  const t = useTranslations();
  const errorMessage = useApiErrorMessage();
  const { workshop } = usePanelWorkshop();
  const [status, setStatus] = useState<InvoiceStatus | null>("ISSUED");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const debouncedSearch = useDebouncedValue(search, SEARCH_DEBOUNCE_MS);
  const invoices = useInvoiceList(workshop.id, { status, search: debouncedSearch, offset });
  const page = invoices.data;
  const firstItem = page && page.total > 0 ? page.offset + 1 : 0;
  const lastItem = page ? page.offset + page.items.length : 0;

  return (
    <SectionCard title={t("invoices.list.title")} description={t("invoices.list.description")}>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem] sm:items-end">
        <FormField
          id="invoice-search"
          type="search"
          label={t("invoices.list.search")}
          placeholder={t("invoices.list.searchPlaceholder")}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setOffset(0);
          }}
        />
        <SelectField
          id="invoice-status"
          label={t("invoices.list.statusFilter")}
          value={status ?? ALL_STATUSES}
          onChange={(event) => {
            setStatus(toStatus(event.target.value));
            setOffset(0);
          }}
        >
          <option value={ALL_STATUSES}>{t("invoices.list.allStatuses")}</option>
          {INVOICE_STATUSES.map((value) => (
            <option key={value} value={value}>
              {t(`invoices.status.${value}`)}
            </option>
          ))}
        </SelectField>
      </div>
      {invoices.isError ? (
        <StatusMessage tone="error" message={errorMessage(invoices.error)} />
      ) : null}
      {invoices.isPending ? <LoadingState label={t("common.loading")} /> : null}
      {page?.items.length === 0 ? (
        <EmptyState icon={ReceiptTextIcon} title={t("invoices.list.empty")} />
      ) : null}
      {page && page.items.length > 0 ? (
        <>
          <div className="relative overflow-x-auto">
            <Table stacked>
              <TableCaption className="sr-only">{t("invoices.list.title")}</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">{t("invoices.list.columns.number")}</TableHead>
                  <TableHead scope="col">{t("invoices.list.columns.issueDate")}</TableHead>
                  <TableHead scope="col">{t("invoices.list.columns.buyer")}</TableHead>
                  <TableHead scope="col">{t("invoices.list.columns.gross")}</TableHead>
                  <TableHead scope="col">{t("invoices.list.columns.status")}</TableHead>
                  <TableHead scope="col">{t("invoices.list.columns.dueDate")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {page.items.map((invoice) => (
                  <TableRow key={invoice.id}>
                    <TableCell className="font-medium max-lg:text-base">
                      <Link
                        href={{
                          pathname: "/panel/orders/[orderId]",
                          params: { orderId: invoice.order_id },
                        }}
                        className="underline-offset-4 hover:underline"
                      >
                        {invoice.number}
                      </Link>
                    </TableCell>
                    <TableCell label={t("invoices.list.columns.issueDate")}>
                      {formatDate(invoice.issue_date)}
                    </TableCell>
                    <TableCell
                      label={t("invoices.list.columns.buyer")}
                      className="min-w-40 whitespace-normal"
                    >
                      {invoice.buyer_name}
                    </TableCell>
                    <TableCell label={t("invoices.list.columns.gross")} className="tabular-nums">
                      {formatCurrency(invoice.total_gross)}
                    </TableCell>
                    <TableCell label={t("invoices.list.columns.status")}>
                      <div className="grid justify-items-start gap-1">
                        <InvoiceStatusBadge status={invoice.status} />
                        {invoice.payment_method ? (
                          <span className="text-xs text-muted-foreground">
                            {t(`invoices.payment.methods.${invoice.payment_method}`)}
                          </span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell label={t("invoices.list.columns.dueDate")}>
                      {formatDate(invoice.due_date)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              {t("common.summary", { from: firstItem, to: lastItem, total: page.total })}
            </p>
            {page.total > INVOICE_LIST_PAGE_SIZE ? (
              <nav aria-label={t("common.pagination")} className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={offset === 0}
                  onClick={() => setOffset(Math.max(0, offset - INVOICE_LIST_PAGE_SIZE))}
                >
                  {t("common.previousPage")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={offset + INVOICE_LIST_PAGE_SIZE >= page.total}
                  onClick={() => setOffset(offset + INVOICE_LIST_PAGE_SIZE)}
                >
                  {t("common.nextPage")}
                </Button>
              </nav>
            ) : null}
          </div>
        </>
      ) : null}
    </SectionCard>
  );
}
