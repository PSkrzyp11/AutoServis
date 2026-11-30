import { useTranslations } from "next-intl";
import { useCallback } from "react";

import type { InvoiceUnit, QuantityUnit } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";

export function useFormatQuantity(): (
  quantity: string,
  unit: QuantityUnit | InvoiceUnit,
) => string {
  const t = useTranslations("units");
  return useCallback(
    (quantity: string, unit: QuantityUnit | InvoiceUnit) => `${formatNumber(quantity)} ${t(unit)}`,
    [t],
  );
}
