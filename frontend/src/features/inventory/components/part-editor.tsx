"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";

import { FormField } from "@/components/form-field";
import { SelectField } from "@/components/native-select";
import { StatusMessage } from "@/components/status-message";
import { Button } from "@/components/ui/button";
import {
  PART_NAME_MAX_LENGTH,
  type PartDraft,
  type PartDraftErrors,
  SKU_MAX_LENGTH,
  toPartUnitOption,
  toPartVatRate,
  validatePartDraft,
} from "@/features/inventory/part-form";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";
import { PART_UNITS, VAT_RATES } from "@/lib/api/types";

export function PartEditor({
  idPrefix,
  initialDraft,
  isNew,
  submitLabel,
  isPending,
  error,
  onSubmit,
  onCancel,
}: {
  idPrefix: string;
  initialDraft: PartDraft;
  isNew: boolean;
  submitLabel: string;
  isPending: boolean;
  error: unknown;
  onSubmit: (draft: PartDraft, reset: () => void) => void;
  onCancel?: () => void;
}) {
  const t = useTranslations();
  const errorMessage = useApiErrorMessage();
  const [draft, setDraft] = useState(initialDraft);
  const [errors, setErrors] = useState<PartDraftErrors>({});
  const errorText = (key: keyof PartDraft) => {
    const code = errors[key];
    return code ? t(`inventory.validation.${code}`) : undefined;
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validationErrors = validatePartDraft(draft, isNew);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length === 0) {
      onSubmit(draft, () => setDraft(initialDraft));
    }
  };

  return (
    <form
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
      method="post"
      noValidate
      onSubmit={handleSubmit}
    >
      {error ? (
        <div className="sm:col-span-2 lg:col-span-3">
          <StatusMessage tone="error" message={errorMessage(error)} />
        </div>
      ) : null}
      <FormField
        id={`${idPrefix}-sku`}
        label={t("inventory.fields.sku")}
        value={draft.sku}
        maxLength={SKU_MAX_LENGTH}
        autoCapitalize="characters"
        error={errorText("sku")}
        onChange={(event) => setDraft({ ...draft, sku: event.target.value })}
      />
      <div className="sm:col-span-1 lg:col-span-2">
        <FormField
          id={`${idPrefix}-name`}
          label={t("inventory.fields.name")}
          value={draft.name}
          maxLength={PART_NAME_MAX_LENGTH}
          error={errorText("name")}
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
        />
      </div>
      <SelectField
        id={`${idPrefix}-unit`}
        label={t("inventory.fields.unit")}
        value={draft.unit}
        onChange={(event) => setDraft({ ...draft, unit: toPartUnitOption(event.target.value) })}
      >
        {PART_UNITS.map((unit) => (
          <option key={unit} value={unit}>
            {t(`inventory.unitNames.${unit}`)}
          </option>
        ))}
      </SelectField>
      <FormField
        id={`${idPrefix}-price`}
        inputMode="decimal"
        label={t("inventory.fields.priceNet")}
        value={draft.priceNet}
        error={errorText("priceNet")}
        onChange={(event) => setDraft({ ...draft, priceNet: event.target.value })}
      />
      <SelectField
        id={`${idPrefix}-vat`}
        label={t("inventory.fields.vatRate")}
        value={draft.vatRate}
        onChange={(event) => setDraft({ ...draft, vatRate: toPartVatRate(event.target.value) })}
      >
        {VAT_RATES.map((rate) => (
          <option key={rate} value={rate}>
            {t("estimates.vatRate", { rate })}
          </option>
        ))}
      </SelectField>
      <FormField
        id={`${idPrefix}-min`}
        inputMode="decimal"
        label={t("inventory.fields.minQuantity")}
        value={draft.minQuantity}
        error={errorText("minQuantity")}
        onChange={(event) => setDraft({ ...draft, minQuantity: event.target.value })}
      />
      {isNew ? (
        <FormField
          id={`${idPrefix}-initial`}
          inputMode="decimal"
          label={t("inventory.fields.initialQuantity")}
          value={draft.initialQuantity}
          error={errorText("initialQuantity")}
          onChange={(event) => setDraft({ ...draft, initialQuantity: event.target.value })}
        />
      ) : null}
      <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
        <Button type="submit" disabled={isPending}>
          {isPending ? t("common.saving") : submitLabel}
        </Button>
        {onCancel ? (
          <Button type="button" variant="ghost" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
