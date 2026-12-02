"use client";

import { PackageIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { FormField } from "@/components/form-field";
import { LoadingState } from "@/components/loading-state";
import { SelectField } from "@/components/native-select";
import { SectionCard } from "@/components/section-card";
import { StatusMessage } from "@/components/status-message";
import { Badge } from "@/components/ui/badge";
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
import { useCreatePart, useParts } from "@/features/inventory/api";
import { PartDetails } from "@/features/inventory/components/part-details";
import { PartEditor } from "@/features/inventory/components/part-editor";
import { EMPTY_PART_DRAFT, toPartCreatePayload } from "@/features/inventory/part-form";
import type { PartFilters } from "@/features/inventory/query-keys";
import { usePanelWorkshop } from "@/features/workshop-panel/components/panel-shell";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useFormatQuantity } from "@/hooks/use-format-quantity";
import { type Part, PART_SORT_FIELDS, type PartSortField, type SortOrder } from "@/lib/api/types";
import { formatCurrency } from "@/lib/format";

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;
const COLUMN_COUNT = 7;
const SORT_ORDERS: readonly SortOrder[] = ["asc", "desc"];

type SortOption = { value: string; sortBy: PartSortField; sortOrder: SortOrder };

const SORT_OPTIONS: readonly SortOption[] = PART_SORT_FIELDS.flatMap((sortBy) =>
  SORT_ORDERS.map((sortOrder) => ({ value: `${sortBy}_${sortOrder}`, sortBy, sortOrder })),
);

const DEFAULT_SORT = SORT_OPTIONS[0] ?? { value: "name_asc", sortBy: "name", sortOrder: "asc" };

function StockCell({ part }: { part: Part }) {
  const t = useTranslations("inventory");
  const formatQuantity = useFormatQuantity();
  const isMissing = part.quantity.startsWith("-");
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium tabular-nums">{formatQuantity(part.quantity, part.unit)}</span>
      {isMissing ? (
        <Badge variant="destructive">{t("missingBadge")}</Badge>
      ) : part.is_below_minimum ? (
        <Badge variant="destructive">{t("lowBadge")}</Badge>
      ) : null}
    </div>
  );
}

function PartRow({
  part,
  isExpanded,
  onToggle,
}: {
  part: Part;
  isExpanded: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations();
  const formatQuantity = useFormatQuantity();
  const { workshop, canManage } = usePanelWorkshop();
  const detailsId = `part-details-${part.id}`;

  return (
    <>
      <TableRow className={part.is_active ? undefined : "text-muted-foreground"}>
        <TableCell label={t("inventory.fields.sku")} className="font-mono text-xs">
          {part.sku}
        </TableCell>
        <TableCell className="min-w-48 font-medium whitespace-normal max-xl:order-first max-xl:text-base">
          {part.name}
          {part.is_active ? null : (
            <Badge variant="outline" className="ml-2">
              {t("common.inactive")}
            </Badge>
          )}
        </TableCell>
        <TableCell label={t("inventory.columns.stock")}>
          <StockCell part={part} />
        </TableCell>
        <TableCell label={t("inventory.columns.minimum")} className="tabular-nums">
          {formatQuantity(part.min_quantity, part.unit)}
        </TableCell>
        <TableCell label={t("inventory.columns.priceNet")} className="tabular-nums">
          {formatCurrency(part.unit_price_net)}
        </TableCell>
        <TableCell label={t("inventory.columns.priceGross")} className="tabular-nums">
          {formatCurrency(part.unit_price_gross)}
        </TableCell>
        <TableCell className="max-xl:pt-2">
          <Button
            variant="outline"
            size="sm"
            aria-expanded={isExpanded}
            aria-controls={isExpanded ? detailsId : undefined}
            aria-label={t(isExpanded ? "inventory.hideDetailsFor" : "inventory.showDetailsFor", {
              name: part.name,
            })}
            onClick={onToggle}
          >
            {isExpanded ? t("inventory.hideDetails") : t("inventory.showDetails")}
          </Button>
        </TableCell>
      </TableRow>
      {isExpanded ? (
        <TableRow id={detailsId} className="hover:bg-transparent">
          <TableCell colSpan={COLUMN_COUNT} className="whitespace-normal">
            <PartDetails part={part} workshopId={workshop.id} canManage={canManage} />
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}

export function InventorySection({
  initialSearch,
  initialBelowMinimum = false,
}: {
  initialSearch: string;
  initialBelowMinimum?: boolean;
}) {
  const t = useTranslations();
  const errorMessage = useApiErrorMessage();
  const { workshop, canManage } = usePanelWorkshop();
  const createPart = useCreatePart(workshop.id);
  const [search, setSearch] = useState(initialSearch);
  const [belowMinimum, setBelowMinimum] = useState(initialBelowMinimum);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [sort, setSort] = useState<SortOption>(DEFAULT_SORT);
  const [offset, setOffset] = useState(0);
  const [expandedPartId, setExpandedPartId] = useState<string | null>(null);
  const debouncedSearch = useDebouncedValue(search, SEARCH_DEBOUNCE_MS);
  const filters: PartFilters = {
    search: debouncedSearch,
    belowMinimum,
    includeInactive,
    sortBy: sort.sortBy,
    sortOrder: sort.sortOrder,
    offset,
    limit: PAGE_SIZE,
  };
  const parts = useParts(workshop.id, filters);
  const page = parts.data;
  const firstItem = page && page.total > 0 ? page.offset + 1 : 0;
  const lastItem = page ? page.offset + page.items.length : 0;

  return (
    <div className="grid gap-6">
      <SectionCard title={t("inventory.title")} description={t("inventory.description")}>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem] sm:items-end">
          <FormField
            id="inventory-search"
            type="search"
            label={t("inventory.search")}
            placeholder={t("inventory.searchPlaceholder")}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setOffset(0);
            }}
          />
          <SelectField
            id="inventory-sort"
            label={t("inventory.sortLabel")}
            value={sort.value}
            onChange={(event) => {
              const option = SORT_OPTIONS.find((item) => item.value === event.target.value);
              if (option) {
                setSort(option);
                setOffset(0);
              }
            }}
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {t(`inventory.sort.${option.sortBy}_${option.sortOrder}`)}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={belowMinimum}
              onChange={(event) => {
                setBelowMinimum(event.target.checked);
                setOffset(0);
              }}
            />
            {t("inventory.onlyBelowMinimum")}
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(event) => {
                setIncludeInactive(event.target.checked);
                setOffset(0);
              }}
            />
            {t("inventory.includeInactive")}
          </label>
        </div>
        {parts.isError ? <StatusMessage tone="error" message={errorMessage(parts.error)} /> : null}
        {parts.isPending ? <LoadingState label={t("common.loading")} /> : null}
        {page?.items.length === 0 ? (
          <EmptyState icon={PackageIcon} title={t("inventory.empty")} />
        ) : null}
        {page && page.items.length > 0 ? (
          <>
            <div className="relative overflow-x-auto">
              <Table stacked>
                <TableCaption className="sr-only">{t("inventory.title")}</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">{t("inventory.fields.sku")}</TableHead>
                    <TableHead scope="col">{t("inventory.fields.name")}</TableHead>
                    <TableHead scope="col">{t("inventory.columns.stock")}</TableHead>
                    <TableHead scope="col">{t("inventory.columns.minimum")}</TableHead>
                    <TableHead scope="col">{t("inventory.columns.priceNet")}</TableHead>
                    <TableHead scope="col">{t("inventory.columns.priceGross")}</TableHead>
                    <TableHead scope="col">
                      <span className="sr-only">{t("inventory.columns.actions")}</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {page.items.map((part) => (
                    <PartRow
                      key={part.id}
                      part={part}
                      isExpanded={expandedPartId === part.id}
                      onToggle={() =>
                        setExpandedPartId(expandedPartId === part.id ? null : part.id)
                      }
                    />
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground">
                {t("common.summary", { from: firstItem, to: lastItem, total: page.total })}
              </p>
              {page.total > PAGE_SIZE ? (
                <nav aria-label={t("common.pagination")} className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={offset === 0}
                    onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                  >
                    {t("common.previousPage")}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={offset + PAGE_SIZE >= page.total}
                    onClick={() => setOffset(offset + PAGE_SIZE)}
                  >
                    {t("common.nextPage")}
                  </Button>
                </nav>
              ) : null}
            </div>
          </>
        ) : null}
      </SectionCard>
      {canManage ? (
        <SectionCard title={t("inventory.addTitle")} description={t("inventory.addDescription")}>
          {createPart.isSuccess ? (
            <StatusMessage
              tone="success"
              message={t("inventory.added", { name: createPart.data.name })}
            />
          ) : null}
          <PartEditor
            idPrefix="new-part"
            initialDraft={EMPTY_PART_DRAFT}
            isNew
            submitLabel={t("inventory.add")}
            isPending={createPart.isPending}
            error={createPart.error}
            onSubmit={(draft, reset) =>
              createPart.mutate(toPartCreatePayload(draft), { onSuccess: reset })
            }
          />
        </SectionCard>
      ) : null}
    </div>
  );
}
