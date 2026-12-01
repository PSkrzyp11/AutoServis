import type { ServiceTypeCreatePayload } from "@/features/workshop-panel/api";
import {
  BAY_TYPES,
  type BayType,
  MAINTENANCE_KINDS,
  type MaintenanceKind,
  type ServiceType,
  VAT_RATES,
} from "@/lib/api/types";

const PRICE_PATTERN = /^\d{1,10}([.,]\d{1,2})?$/;
const DURATION_PATTERN = /^\d{1,3}$/;
const SLOT_MINUTES = 15;
const MAX_DURATION_MINUTES = 480;
const DEFAULT_VAT_RATE = "23";
const DECIMAL_COMMA = ",";
const DECIMAL_POINT = ".";
export const ANY_BAY_TYPE = "";
export const NO_MAINTENANCE_KIND = "";

export type VatRateOption = (typeof VAT_RATES)[number];
export type BayTypeOption = BayType | typeof ANY_BAY_TYPE;
export type MaintenanceKindOption = MaintenanceKind | typeof NO_MAINTENANCE_KIND;

export type ServiceTypeDraft = {
  name: string;
  durationMinutes: string;
  priceNet: string;
  vatRate: VatRateOption;
  requiredBayType: BayTypeOption;
  maintenanceKind: MaintenanceKindOption;
};

export type ServiceTypeDraftErrors = Partial<
  Record<keyof ServiceTypeDraft, "required" | "invalidDuration" | "invalidPrice">
>;

export const EMPTY_SERVICE_TYPE_DRAFT: ServiceTypeDraft = {
  name: "",
  durationMinutes: "60",
  priceNet: "",
  vatRate: DEFAULT_VAT_RATE,
  requiredBayType: ANY_BAY_TYPE,
  maintenanceKind: NO_MAINTENANCE_KIND,
};

export function toMaintenanceKindOption(value: string): MaintenanceKindOption {
  return MAINTENANCE_KINDS.find((kind) => kind === value) ?? NO_MAINTENANCE_KIND;
}

export function toBayTypeOption(value: string): BayTypeOption {
  return BAY_TYPES.find((type) => type === value) ?? ANY_BAY_TYPE;
}

function isVatRateOption(value: string): value is VatRateOption {
  return VAT_RATES.some((rate) => rate === value);
}

export function toVatRateOption(value: string): VatRateOption {
  const integerRate = String(Number(value));
  return isVatRateOption(integerRate) ? integerRate : DEFAULT_VAT_RATE;
}

export function toServiceTypeDraft(serviceType: ServiceType): ServiceTypeDraft {
  return {
    name: serviceType.name,
    durationMinutes: String(serviceType.duration_minutes),
    priceNet: serviceType.base_price_net.replace(DECIMAL_POINT, DECIMAL_COMMA),
    vatRate: toVatRateOption(serviceType.vat_rate),
    requiredBayType: serviceType.required_bay_type ?? ANY_BAY_TYPE,
    maintenanceKind: serviceType.maintenance_kind ?? NO_MAINTENANCE_KIND,
  };
}

export function validateServiceTypeDraft(draft: ServiceTypeDraft): ServiceTypeDraftErrors {
  const errors: ServiceTypeDraftErrors = {};
  if (draft.name.trim() === "") {
    errors.name = "required";
  }
  const duration = Number(draft.durationMinutes);
  const isValidDuration =
    DURATION_PATTERN.test(draft.durationMinutes) &&
    duration >= SLOT_MINUTES &&
    duration <= MAX_DURATION_MINUTES &&
    duration % SLOT_MINUTES === 0;
  if (!isValidDuration) {
    errors.durationMinutes = "invalidDuration";
  }
  if (!PRICE_PATTERN.test(draft.priceNet.trim())) {
    errors.priceNet = "invalidPrice";
  }
  return errors;
}

export function toServiceTypePayload(draft: ServiceTypeDraft): ServiceTypeCreatePayload {
  return {
    name: draft.name.trim(),
    duration_minutes: Number(draft.durationMinutes),
    base_price_net: draft.priceNet.trim().replace(DECIMAL_COMMA, DECIMAL_POINT),
    vat_rate: draft.vatRate,
    required_bay_type: draft.requiredBayType === ANY_BAY_TYPE ? null : draft.requiredBayType,
    maintenance_kind: draft.maintenanceKind === NO_MAINTENANCE_KIND ? null : draft.maintenanceKind,
  };
}
