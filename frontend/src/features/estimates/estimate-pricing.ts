import { divideRoundingHalfUp, fromHundredths, toHundredths } from "@/lib/decimal";
import type { EstimateItemType } from "@/lib/api/types";

const HUNDREDTHS_PER_UNIT = BigInt(100);
const PERCENT_IN_HUNDREDTHS = BigInt(10_000);
const ZERO = BigInt(0);

export type PricedLineInput = {
  type: EstimateItemType;
  quantity: string;
  unitPriceNet: string;
  vatRate: string;
};

export type LineAmounts = {
  net: string;
  vat: string;
  gross: string;
};

export type EstimateTotalsPreview = {
  laborNet: string;
  partsNet: string;
  totalNet: string;
  totalVat: string;
  totalGross: string;
};

type LineHundredths = { net: bigint; vat: bigint };

function lineHundredths(line: PricedLineInput): LineHundredths {
  const quantity = toHundredths(line.quantity);
  const unitPrice = toHundredths(line.unitPriceNet);
  const net = divideRoundingHalfUp(quantity * unitPrice, HUNDREDTHS_PER_UNIT);
  const vat = divideRoundingHalfUp(net * toHundredths(line.vatRate), PERCENT_IN_HUNDREDTHS);
  return { net, vat };
}

export function lineAmounts(line: PricedLineInput): LineAmounts {
  const { net, vat } = lineHundredths(line);
  return { net: fromHundredths(net), vat: fromHundredths(vat), gross: fromHundredths(net + vat) };
}

export function estimateTotals(lines: readonly PricedLineInput[]): EstimateTotalsPreview {
  let laborNet = ZERO;
  let partsNet = ZERO;
  let totalVat = ZERO;
  for (const line of lines) {
    const amounts = lineHundredths(line);
    if (line.type === "LABOR") {
      laborNet += amounts.net;
    } else {
      partsNet += amounts.net;
    }
    totalVat += amounts.vat;
  }
  const totalNet = laborNet + partsNet;
  return {
    laborNet: fromHundredths(laborNet),
    partsNet: fromHundredths(partsNet),
    totalNet: fromHundredths(totalNet),
    totalVat: fromHundredths(totalVat),
    totalGross: fromHundredths(totalNet + totalVat),
  };
}
