import { useTranslations } from "next-intl";
import { useCallback } from "react";

import type { QuantityUnit } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";

export function useFormatQuantity(): (quantity: string, unit: QuantityUnit) => string {
  const t = useTranslations("units");
  return useCallback(
    (quantity: string, unit: QuantityUnit) => `${formatNumber(quantity)} ${t(unit)}`,
    [t],
  );
}
