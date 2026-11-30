"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useForm, useWatch } from "react-hook-form";

import { ConfirmButton } from "@/components/confirm-button";
import { FormField } from "@/components/form-field";
import { SectionCard } from "@/components/section-card";
import { StatusMessage } from "@/components/status-message";
import { Button } from "@/components/ui/button";
import {
  useBillingProfile,
  useDeleteBillingProfile,
  useSaveBillingProfile,
} from "@/features/invoices/api";
import {
  type BillingFormValues,
  createBillingSchema,
  toBillingFormValues,
  toBillingPayload,
} from "@/features/invoices/billing-form-schema";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";
import type { BillingProfile } from "@/lib/api/types";

function BillingForm({ profile }: { profile: BillingProfile | null }) {
  const t = useTranslations("billing");
  const tCommon = useTranslations("common");
  const tValidation = useTranslations("validation");
  const errorMessage = useApiErrorMessage();
  const saveProfile = useSaveBillingProfile();
  const deleteProfile = useDeleteBillingProfile();
  const form = useForm<BillingFormValues>({
    resolver: zodResolver(createBillingSchema(tValidation)),
    defaultValues: toBillingFormValues(profile),
  });
  const { errors } = form.formState;
  const isCompany = useWatch({ control: form.control, name: "isCompany" });
  const mutationError = saveProfile.error ?? deleteProfile.error;

  const onSubmit = form.handleSubmit((values) => {
    deleteProfile.reset();
    saveProfile.mutate(toBillingPayload(values));
  });

  return (
    <form className="grid gap-4 sm:grid-cols-2" method="post" noValidate onSubmit={onSubmit}>
      {mutationError ? (
        <div className="sm:col-span-2">
          <StatusMessage tone="error" message={errorMessage(mutationError)} />
        </div>
      ) : null}
      {saveProfile.isSuccess ? (
        <div className="sm:col-span-2">
          <StatusMessage tone="success" message={t("saved")} />
        </div>
      ) : null}
      {deleteProfile.isSuccess ? (
        <div className="sm:col-span-2">
          <StatusMessage tone="success" message={t("deleted")} />
        </div>
      ) : null}
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" {...form.register("isCompany")} />
        {t("isCompany")}
      </label>
      {isCompany ? (
        <>
          <FormField
            id="billing-company"
            autoComplete="organization"
            label={t("companyName")}
            error={errors.companyName?.message}
            {...form.register("companyName")}
          />
          <FormField
            id="billing-tax-id"
            inputMode="numeric"
            label={t("taxId")}
            error={errors.taxId?.message}
            {...form.register("taxId")}
          />
        </>
      ) : null}
      <div className="sm:col-span-2">
        <FormField
          id="billing-street"
          autoComplete="street-address"
          label={t("street")}
          error={errors.street?.message}
          {...form.register("street")}
        />
      </div>
      <FormField
        id="billing-postal-code"
        autoComplete="postal-code"
        label={t("postalCode")}
        error={errors.postalCode?.message}
        {...form.register("postalCode")}
      />
      <FormField
        id="billing-city"
        autoComplete="address-level2"
        label={t("city")}
        error={errors.city?.message}
        {...form.register("city")}
      />
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Button type="submit" disabled={saveProfile.isPending}>
          {saveProfile.isPending ? tCommon("saving") : t("save")}
        </Button>
        {profile ? (
          <ConfirmButton
            label={t("delete")}
            question={t("deleteQuestion")}
            disabled={deleteProfile.isPending}
            onConfirm={() => {
              saveProfile.reset();
              deleteProfile.mutate(undefined, {
                onSuccess: () => form.reset(toBillingFormValues(null)),
              });
            }}
          />
        ) : null}
      </div>
    </form>
  );
}

export function BillingProfileCard() {
  const t = useTranslations("billing");
  const tCommon = useTranslations("common");
  const errorMessage = useApiErrorMessage();
  const profile = useBillingProfile();

  return (
    <SectionCard title={t("title")} description={t("description")}>
      {profile.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {tCommon("loading")}
        </p>
      ) : null}
      {profile.isError ? (
        <StatusMessage tone="error" message={errorMessage(profile.error)} />
      ) : null}
      {profile.isSuccess ? <BillingForm profile={profile.data} /> : null}
    </SectionCard>
  );
}
