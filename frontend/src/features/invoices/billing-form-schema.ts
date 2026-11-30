import { z } from "zod";

import type { ValidationTranslator } from "@/features/auth/schemas";
import {
  isValidTaxId,
  normalizeTaxId,
  POSTAL_CODE_PATTERN,
} from "@/features/workshops/workshop-form-schema";
import type { BillingProfile, BillingProfileUpdate } from "@/lib/api/types";

const TEXT_MIN_LENGTH = 2;
const COMPANY_MAX_LENGTH = 200;
const STREET_MAX_LENGTH = 200;
const CITY_MAX_LENGTH = 100;

function text(t: ValidationTranslator, maxLength: number) {
  return z
    .string()
    .trim()
    .min(TEXT_MIN_LENGTH, { error: t("required") })
    .max(maxLength, { error: t("textTooLong", { max: maxLength }) });
}

export function createBillingSchema(t: ValidationTranslator) {
  return z
    .object({
      isCompany: z.boolean(),
      companyName: z.string().trim(),
      taxId: z.string().trim(),
      street: text(t, STREET_MAX_LENGTH),
      postalCode: z
        .string()
        .trim()
        .regex(POSTAL_CODE_PATTERN, { error: t("invalidPostalCode") }),
      city: text(t, CITY_MAX_LENGTH),
    })
    .superRefine((values, context) => {
      if (!values.isCompany) {
        return;
      }
      if (values.companyName.length < TEXT_MIN_LENGTH) {
        context.addIssue({ code: "custom", path: ["companyName"], message: t("required") });
      } else if (values.companyName.length > COMPANY_MAX_LENGTH) {
        context.addIssue({
          code: "custom",
          path: ["companyName"],
          message: t("textTooLong", { max: COMPANY_MAX_LENGTH }),
        });
      }
      if (!isValidTaxId(values.taxId)) {
        context.addIssue({ code: "custom", path: ["taxId"], message: t("invalidTaxId") });
      }
    });
}

export type BillingFormValues = z.infer<ReturnType<typeof createBillingSchema>>;

export const EMPTY_BILLING_FORM: BillingFormValues = {
  isCompany: false,
  companyName: "",
  taxId: "",
  street: "",
  postalCode: "",
  city: "",
};

export function toBillingFormValues(profile: BillingProfile | null): BillingFormValues {
  if (profile === null) {
    return EMPTY_BILLING_FORM;
  }
  return {
    isCompany: profile.company_name !== null,
    companyName: profile.company_name ?? "",
    taxId: profile.tax_id ?? "",
    street: profile.street,
    postalCode: profile.postal_code,
    city: profile.city,
  };
}

export function toBillingPayload(values: BillingFormValues): BillingProfileUpdate {
  return {
    company_name: values.isCompany ? values.companyName.trim() : null,
    tax_id: values.isCompany ? normalizeTaxId(values.taxId) : null,
    street: values.street.trim(),
    postal_code: values.postalCode.trim(),
    city: values.city.trim(),
  };
}
