"use client";

import { useSearchParams } from "next/navigation";

import { InventorySection } from "@/features/inventory/components/inventory-section";
import {
  ENABLED_FLAG,
  INVENTORY_BELOW_MINIMUM_PARAM,
  INVENTORY_SEARCH_PARAM,
} from "@/features/inventory/query-keys";

export function InventoryView() {
  const searchParams = useSearchParams();
  const initialSearch = searchParams.get(INVENTORY_SEARCH_PARAM) ?? "";
  const initialBelowMinimum = searchParams.get(INVENTORY_BELOW_MINIMUM_PARAM) === ENABLED_FLAG;
  return (
    <InventorySection
      key={`${initialSearch}-${initialBelowMinimum}`}
      initialSearch={initialSearch}
      initialBelowMinimum={initialBelowMinimum}
    />
  );
}
