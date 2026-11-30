import type { PricedLineInput } from "@/features/estimates/estimate-pricing";
import {
  fromHundredths,
  isSignedDecimal,
  isUnsignedDecimal,
  toApiDecimal,
  toHundredths,
  toInputDecimal,
} from "@/lib/decimal";
import {
  type EstimateItemsUpdate,
  type EstimateStatus,
  type Part,
  type QuantityUnit,
  type StaffEstimate,
  type StaffEstimateItem,
  VAT_RATES,
} from "@/lib/api/types";

export const MAX_ESTIMATE_LINES = 50;
export const LABOR_NAME_MIN_LENGTH = 2;
export const LABOR_NAME_MAX_LENGTH = 200;
export const DEFAULT_LABOR_VAT_RATE = "23";
export const DEFAULT_LABOR_HOURS = "1";
export const DEFAULT_PART_QUANTITY = "1";

const ZERO = BigInt(0);
const DRAFTABLE_ORDER_STATUSES = ["RECEIVED", "DIAGNOSIS"] as const;
const ESTIMATE_SEND_STATUS = "DIAGNOSIS";
const OPEN_ESTIMATE_STATUSES: readonly EstimateStatus[] = ["DRAFT", "SENT"];

export type LaborVatRate = (typeof VAT_RATES)[number];

export type PartDraftLine = {
  key: string;
  type: "PART";
  partId: string;
  name: string;
  unit: QuantityUnit;
  quantity: string;
  unitPriceNet: string;
  vatRate: string;
  stockQuantity: string | null;
};

export type LaborDraftLine = {
  key: string;
  type: "LABOR";
  name: string;
  quantity: string;
  unitPriceNet: string;
  vatRate: LaborVatRate;
};

export type DraftLine = PartDraftLine | LaborDraftLine;

export type LineErrorCode = "laborNameLength" | "invalidQuantity" | "invalidPrice";
export type LineErrors = Partial<Record<"name" | "quantity" | "unitPriceNet", LineErrorCode>>;
export type DraftErrors = Record<string, LineErrors>;

export function isOpenEstimate(estimate: { status: EstimateStatus }): boolean {
  return OPEN_ESTIMATE_STATUSES.includes(estimate.status);
}

export type SendBlocker = "notInDiagnosis" | "needsDiagnosis" | "empty" | null;

export function sendBlocker(
  order: { status: string; has_diagnosis: boolean },
  lineCount: number,
): SendBlocker {
  if (order.status !== ESTIMATE_SEND_STATUS) {
    return "notInDiagnosis";
  }
  if (!order.has_diagnosis) {
    return "needsDiagnosis";
  }
  return lineCount === 0 ? "empty" : null;
}

export function canDraftEstimate(orderStatus: string): boolean {
  return (DRAFTABLE_ORDER_STATUSES as readonly string[]).includes(orderStatus);
}

export function toLaborVatRate(value: string): LaborVatRate {
  const integerRate = String(Number(value));
  return VAT_RATES.find((rate) => rate === integerRate) ?? DEFAULT_LABOR_VAT_RATE;
}

export function toDraftLine(item: StaffEstimateItem): DraftLine {
  const common = {
    key: item.id,
    name: item.name,
    quantity: toInputDecimal(item.quantity),
    unitPriceNet: toInputDecimal(item.unit_price_net),
  };
  if (item.type === "LABOR" || item.part_id === null) {
    return { ...common, type: "LABOR", vatRate: toLaborVatRate(item.vat_rate) };
  }
  return {
    ...common,
    type: "PART",
    partId: item.part_id,
    unit: item.unit,
    vatRate: item.vat_rate,
    stockQuantity: item.stock_quantity,
  };
}

export function toDraftLines(estimate: StaffEstimate): DraftLine[] {
  return [...estimate.items]
    .sort((first, second) => first.position - second.position)
    .map(toDraftLine);
}

export function newPartLine(part: Part, key: string): PartDraftLine {
  return {
    key,
    type: "PART",
    partId: part.id,
    name: part.name,
    unit: part.unit,
    quantity: DEFAULT_PART_QUANTITY,
    unitPriceNet: toInputDecimal(part.unit_price_net),
    vatRate: part.vat_rate,
    stockQuantity: part.quantity,
  };
}

export function newLaborLine(laborRateNet: string, key: string): LaborDraftLine {
  return {
    key,
    type: "LABOR",
    name: "",
    quantity: DEFAULT_LABOR_HOURS,
    unitPriceNet: toInputDecimal(laborRateNet),
    vatRate: DEFAULT_LABOR_VAT_RATE,
  };
}

function isPositiveQuantity(value: string): boolean {
  return isUnsignedDecimal(value) && toHundredths(value) > ZERO;
}

export function validateLine(line: DraftLine): LineErrors {
  const errors: LineErrors = {};
  const nameLength = line.name.trim().length;
  if (
    line.type === "LABOR" &&
    (nameLength < LABOR_NAME_MIN_LENGTH || nameLength > LABOR_NAME_MAX_LENGTH)
  ) {
    errors.name = "laborNameLength";
  }
  if (!isPositiveQuantity(line.quantity)) {
    errors.quantity = "invalidQuantity";
  }
  if (!isUnsignedDecimal(line.unitPriceNet)) {
    errors.unitPriceNet = "invalidPrice";
  }
  return errors;
}

export function validateDraft(lines: readonly DraftLine[]): DraftErrors {
  const errors: DraftErrors = {};
  for (const line of lines) {
    const lineErrors = validateLine(line);
    if (Object.keys(lineErrors).length > 0) {
      errors[line.key] = lineErrors;
    }
  }
  return errors;
}

export function isLineValid(line: DraftLine): boolean {
  return Object.keys(validateLine(line)).length === 0;
}

export function toPricedLine(line: DraftLine): PricedLineInput {
  return {
    type: line.type,
    quantity: line.quantity,
    unitPriceNet: line.unitPriceNet,
    vatRate: line.vatRate,
  };
}

export function pricedValidLines(lines: readonly DraftLine[]): PricedLineInput[] {
  return lines.filter(isLineValid).map(toPricedLine);
}

function canonicalDecimal(value: string): string {
  return isSignedDecimal(value) ? fromHundredths(toHundredths(value)) : toApiDecimal(value);
}

export function toItemsPayload(lines: readonly DraftLine[]): EstimateItemsUpdate {
  return {
    items: lines.map((line) =>
      line.type === "PART"
        ? {
            type: "PART",
            part_id: line.partId,
            quantity: canonicalDecimal(line.quantity),
            unit_price_net: canonicalDecimal(line.unitPriceNet),
          }
        : {
            type: "LABOR",
            name: line.name.trim(),
            quantity: canonicalDecimal(line.quantity),
            unit_price_net: canonicalDecimal(line.unitPriceNet),
            vat_rate: line.vatRate,
          },
    ),
  };
}

export function isSameDraft(first: readonly DraftLine[], second: readonly DraftLine[]): boolean {
  return JSON.stringify(toItemsPayload(first)) === JSON.stringify(toItemsPayload(second));
}

export function missingStock(line: DraftLine): string | null {
  if (line.type !== "PART" || line.stockQuantity === null || !isPositiveQuantity(line.quantity)) {
    return null;
  }
  const stock = toHundredths(line.stockQuantity);
  const available = stock > ZERO ? stock : ZERO;
  const shortage = toHundredths(line.quantity) - available;
  return shortage > ZERO ? fromHundredths(shortage) : null;
}
