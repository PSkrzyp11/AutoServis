import type { PartSortField, SortOrder } from "@/lib/api/types";

export const INVENTORY_SEARCH_PARAM = "search";
export const INVENTORY_BELOW_MINIMUM_PARAM = "belowMinimum";
export const ENABLED_FLAG = "true";

export type PartFilters = {
  search: string;
  belowMinimum: boolean;
  includeInactive: boolean;
  sortBy: PartSortField;
  sortOrder: SortOrder;
  offset: number;
  limit: number;
};

export const inventoryKeys = {
  all: ["parts"] as const,
  workshop: (workshopId: string) => ["parts", workshopId] as const,
  list: (workshopId: string, filters: PartFilters) =>
    ["parts", workshopId, "list", filters] as const,
  movements: (workshopId: string, partId: string, offset: number) =>
    ["parts", workshopId, "movements", partId, offset] as const,
};
