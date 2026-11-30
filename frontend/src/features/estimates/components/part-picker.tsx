"use client";

import { PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { StatusMessage } from "@/components/status-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useParts } from "@/features/inventory/api";
import type { PartFilters } from "@/features/inventory/query-keys";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useFormatQuantity } from "@/hooks/use-format-quantity";
import type { Part } from "@/lib/api/types";
import { formatCurrency } from "@/lib/format";

const SEARCH_DEBOUNCE_MS = 300;
const MIN_SEARCH_LENGTH = 2;
const RESULTS_LIMIT = 8;

function searchFilters(search: string): PartFilters {
  return {
    search,
    belowMinimum: false,
    includeInactive: false,
    sortBy: "name",
    sortOrder: "asc",
    offset: 0,
    limit: RESULTS_LIMIT,
  };
}

export function PartPicker({
  workshopId,
  disabled,
  onPick,
}: {
  workshopId: string;
  disabled: boolean;
  onPick: (part: Part) => void;
}) {
  const t = useTranslations("estimates.picker");
  const errorMessage = useApiErrorMessage();
  const formatQuantity = useFormatQuantity();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search.trim(), SEARCH_DEBOUNCE_MS);
  const isSearching = debouncedSearch.length >= MIN_SEARCH_LENGTH;
  const parts = useParts(workshopId, searchFilters(debouncedSearch), isSearching);
  const results = isSearching ? (parts.data?.items ?? []) : [];

  return (
    <div className="grid gap-2">
      <Label htmlFor="estimate-part-search">{t("label")}</Label>
      <Input
        id="estimate-part-search"
        type="search"
        value={search}
        disabled={disabled}
        placeholder={t("placeholder")}
        aria-describedby="estimate-part-search-hint"
        onChange={(event) => setSearch(event.target.value)}
      />
      <p id="estimate-part-search-hint" className="text-xs text-muted-foreground">
        {t("hint", { min: MIN_SEARCH_LENGTH })}
      </p>
      {parts.isError && isSearching ? (
        <StatusMessage tone="error" message={errorMessage(parts.error)} />
      ) : null}
      {isSearching && parts.isSuccess && results.length === 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("noResults")}
        </p>
      ) : null}
      {results.length > 0 ? (
        <ul aria-label={t("resultsLabel")} className="grid gap-1 rounded-lg border p-1">
          {results.map((part) => (
            <li
              key={part.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md px-2 py-1.5 hover:bg-muted"
            >
              <span className="min-w-0 text-sm">
                <span className="font-medium">{part.name}</span>{" "}
                <span className="font-mono text-xs text-muted-foreground">{part.sku}</span>
                <span className="block text-xs text-muted-foreground">
                  {t("stockAndPrice", {
                    stock: formatQuantity(part.quantity, part.unit),
                    price: formatCurrency(part.unit_price_net),
                  })}
                </span>
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={disabled}
                aria-label={t("addPart", { name: part.name })}
                onClick={() => {
                  onPick(part);
                  setSearch("");
                }}
              >
                <PlusIcon aria-hidden="true" />
                {t("add")}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
