import { describe, expect, it } from "vitest";

import {
  createBillingSchema,
  EMPTY_BILLING_FORM,
  toBillingFormValues,
  toBillingPayload,
} from "@/features/invoices/billing-form-schema";
import type { ValidationTranslator } from "@/features/auth/schemas";

const t = ((key: string) => key) as unknown as ValidationTranslator;
const schema = createBillingSchema(t);
const ADDRESS = { street: "ul. Długa 5", postalCode: "31-147", city: "Kraków" };

function issues(values: Record<string, unknown>) {
  const result = schema.safeParse({ ...EMPTY_BILLING_FORM, ...values });
  return result.success
    ? {}
    : Object.fromEntries(result.error.issues.map((issue) => [issue.path[0], issue.message]));
}

describe("billing form", () => {
  it("accepts a private address without company data", () => {
    expect(issues(ADDRESS)).toEqual({});
  });

  it("requires a company name and a valid NIP for companies", () => {
    expect(issues({ ...ADDRESS, isCompany: true, taxId: "1234567890" })).toEqual({
      companyName: "required",
      taxId: "invalidTaxId",
    });
    expect(
      issues({
        ...ADDRESS,
        isCompany: true,
        companyName: "Król Transport",
        taxId: "677-235-49-13",
      }),
    ).toEqual({});
  });

  it("validates the address", () => {
    expect(issues({ street: "", postalCode: "31147", city: "K" })).toEqual({
      street: "required",
      postalCode: "invalidPostalCode",
      city: "required",
    });
  });

  it("builds the payload and maps saved details back", () => {
    const payload = toBillingPayload({
      ...EMPTY_BILLING_FORM,
      ...ADDRESS,
      isCompany: true,
      companyName: " Król Transport ",
      taxId: "677-235-49-13",
    });

    expect(payload).toEqual({
      company_name: "Król Transport",
      tax_id: "6772354913",
      street: "ul. Długa 5",
      postal_code: "31-147",
      city: "Kraków",
    });
    expect(toBillingPayload({ ...EMPTY_BILLING_FORM, ...ADDRESS, companyName: "x" })).toMatchObject(
      {
        company_name: null,
        tax_id: null,
      },
    );
    expect(
      toBillingFormValues({
        company_name: payload.company_name ?? null,
        tax_id: payload.tax_id ?? null,
        street: payload.street,
        postal_code: payload.postal_code,
        city: payload.city,
      }),
    ).toMatchObject({
      isCompany: true,
      taxId: "6772354913",
    });
    expect(toBillingFormValues(null)).toEqual(EMPTY_BILLING_FORM);
  });
});
