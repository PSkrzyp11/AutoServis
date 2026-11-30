"use client";

import { useSearchParams } from "next/navigation";

import { InventorySection } from "@/features/inventory/components/inventory-section";
import { INVENTORY_SEARCH_PARAM } from "@/features/inventory/query-keys";

export function InventoryView() {
  const searchParams = useSearchParams();
  const initialSearch = searchParams.get(INVENTORY_SEARCH_PARAM) ?? "";
  return <InventorySection key={initialSearch} initialSearch={initialSearch} />;
}
