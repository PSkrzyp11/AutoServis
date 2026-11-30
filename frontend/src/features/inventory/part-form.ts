import {
  fromHundredths,
  isSignedDecimal,
  isUnsignedDecimal,
  toApiDecimal,
  toHundredths,
  toInputDecimal,
} from "@/lib/decimal";
import {
  type ManualMovementReason,
  type Part,
  type PartCreate,
  type PartUpdate,
  PART_UNITS,
  type StockMovementCreate,
  VAT_RATES,
} from "@/lib/api/types";

export const SKU_MAX_LENGTH = 64;
export const PART_NAME_MIN_LENGTH = 2;
export const PART_NAME_MAX_LENGTH = 150;
export const MOVEMENT_NOTE_MAX_LENGTH = 300;

const SKU_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;
const DEFAULT_VAT_RATE = "23";
const DEFAULT_UNIT = "PIECE";
const ZERO = BigInt(0);

export type PartUnitOption = (typeof PART_UNITS)[number];
export type PartVatRate = (typeof VAT_RATES)[number];

export type PartDraft = {
  sku: string;
  name: string;
  unit: PartUnitOption;
  priceNet: string;
  vatRate: PartVatRate;
  minQuantity: string;
  initialQuantity: string;
};

export type PartDraftErrorCode =
  "invalidSku" | "partNameLength" | "invalidPrice" | "invalidQuantity";

export type PartDraftErrors = Partial<Record<keyof PartDraft, PartDraftErrorCode>>;

export const EMPTY_PART_DRAFT: PartDraft = {
  sku: "",
  name: "",
  unit: DEFAULT_UNIT,
  priceNet: "",
  vatRate: DEFAULT_VAT_RATE,
  minQuantity: "0",
  initialQuantity: "0",
};

export function toPartUnitOption(value: string): PartUnitOption {
  return PART_UNITS.find((unit) => unit === value) ?? DEFAULT_UNIT;
}

export function toPartVatRate(value: string): PartVatRate {
  const integerRate = String(Number(value));
  return VAT_RATES.find((rate) => rate === integerRate) ?? DEFAULT_VAT_RATE;
}

export function toPartDraft(part: Part): PartDraft {
  return {
    sku: part.sku,
    name: part.name,
    unit: toPartUnitOption(part.unit),
    priceNet: toInputDecimal(part.unit_price_net),
    vatRate: toPartVatRate(part.vat_rate),
    minQuantity: toInputDecimal(part.min_quantity),
    initialQuantity: "0",
  };
}

export function validatePartDraft(draft: PartDraft, isNew: boolean): PartDraftErrors {
  const errors: PartDraftErrors = {};
  const sku = draft.sku.trim();
  if (sku.length === 0 || sku.length > SKU_MAX_LENGTH || !SKU_PATTERN.test(sku)) {
    errors.sku = "invalidSku";
  }
  const nameLength = draft.name.trim().length;
  if (nameLength < PART_NAME_MIN_LENGTH || nameLength > PART_NAME_MAX_LENGTH) {
    errors.name = "partNameLength";
  }
  if (!isUnsignedDecimal(draft.priceNet)) {
    errors.priceNet = "invalidPrice";
  }
  if (!isUnsignedDecimal(draft.minQuantity)) {
    errors.minQuantity = "invalidQuantity";
  }
  if (isNew && !isUnsignedDecimal(draft.initialQuantity)) {
    errors.initialQuantity = "invalidQuantity";
  }
  return errors;
}

export function toPartCreatePayload(draft: PartDraft): PartCreate {
  return {
    sku: draft.sku.trim().toUpperCase(),
    name: draft.name.trim(),
    unit: draft.unit,
    unit_price_net: toApiDecimal(draft.priceNet),
    vat_rate: draft.vatRate,
    min_quantity: toApiDecimal(draft.minQuantity),
    initial_quantity: toApiDecimal(draft.initialQuantity),
  };
}

export function toPartUpdatePayload(draft: PartDraft): PartUpdate {
  return {
    sku: draft.sku.trim().toUpperCase(),
    name: draft.name.trim(),
    unit: draft.unit,
    unit_price_net: toApiDecimal(draft.priceNet),
    vat_rate: draft.vatRate,
    min_quantity: toApiDecimal(draft.minQuantity),
  };
}

export type MovementDraft = {
  reason: ManualMovementReason;
  quantity: string;
  note: string;
};

export type MovementDraftErrors = Partial<
  Record<keyof MovementDraft, "invalidDelivery" | "invalidCorrection" | "noteRequired">
>;

export const EMPTY_MOVEMENT_DRAFT: MovementDraft = {
  reason: "DELIVERY",
  quantity: "",
  note: "",
};

export function validateMovementDraft(draft: MovementDraft): MovementDraftErrors {
  const errors: MovementDraftErrors = {};
  if (draft.reason === "DELIVERY") {
    if (!isUnsignedDecimal(draft.quantity) || toHundredths(draft.quantity) <= ZERO) {
      errors.quantity = "invalidDelivery";
    }
    return errors;
  }
  if (!isSignedDecimal(draft.quantity) || toHundredths(draft.quantity) === ZERO) {
    errors.quantity = "invalidCorrection";
  }
  if (draft.note.trim().length === 0) {
    errors.note = "noteRequired";
  }
  return errors;
}

export function toMovementPayload(draft: MovementDraft): StockMovementCreate {
  const note = draft.note.trim();
  return {
    reason: draft.reason,
    delta: fromHundredths(toHundredths(draft.quantity)),
    note: note === "" ? null : note,
  };
}
