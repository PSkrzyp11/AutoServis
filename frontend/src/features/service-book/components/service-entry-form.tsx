"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { useForm } from "react-hook-form";

import { FormField } from "@/components/form-field";
import { SelectField } from "@/components/native-select";
import { StatusMessage } from "@/components/status-message";
import { TextArea } from "@/components/text-area";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  createServiceEntrySchema,
  DESCRIPTION_MAX_LENGTH,
  emptyServiceEntryForm,
  NO_MAINTENANCE_KIND,
  type ServiceEntryFormValues,
  toServiceEntryPayload,
  WORKSHOP_NAME_MAX_LENGTH,
} from "@/features/service-book/entry-form-schema";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";
import { MAINTENANCE_KINDS, type ServiceEntryCreate } from "@/lib/api/types";
import type { DayKey } from "@/lib/day-keys";

type ServiceEntryFormProps = {
  today: DayKey;
  isPending: boolean;
  error: unknown;
  onSubmit: (payload: ServiceEntryCreate) => void;
  onCancel: () => void;
};

const ID_PREFIX = "service-entry";

export function ServiceEntryForm({
  today,
  isPending,
  error,
  onSubmit,
  onCancel,
}: ServiceEntryFormProps) {
  const t = useTranslations();
  const tValidation = useTranslations("validation");
  const errorMessage = useApiErrorMessage();
  const schema = useMemo(() => createServiceEntrySchema(tValidation, today), [tValidation, today]);
  const form = useForm<ServiceEntryFormValues>({
    resolver: zodResolver(schema),
    defaultValues: emptyServiceEntryForm(today),
  });
  const { errors } = form.formState;
  const descriptionErrorId = `${ID_PREFIX}-description-error`;
  const kindHintId = `${ID_PREFIX}-kind-hint`;

  return (
    <form
      className="grid gap-4"
      method="post"
      noValidate
      onSubmit={form.handleSubmit((values) => onSubmit(toServiceEntryPayload(values)))}
    >
      {error ? <StatusMessage tone="error" message={errorMessage(error)} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          id={`${ID_PREFIX}-performed-on`}
          type="date"
          max={today}
          label={t("serviceBook.fields.performedOn")}
          error={errors.performedOn?.message}
          {...form.register("performedOn")}
        />
        <FormField
          id={`${ID_PREFIX}-mileage`}
          inputMode="numeric"
          autoComplete="off"
          label={t("serviceBook.fields.mileage")}
          error={errors.mileageKm?.message}
          {...form.register("mileageKm")}
        />
        <div className="grid gap-1 sm:col-span-2">
          <SelectField
            id={`${ID_PREFIX}-kind`}
            label={t("serviceBook.fields.maintenanceKind")}
            aria-describedby={kindHintId}
            {...form.register("maintenanceKind")}
          >
            <option value={NO_MAINTENANCE_KIND}>{t("serviceBook.fields.noMaintenanceKind")}</option>
            {MAINTENANCE_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {t(`maintenanceKindTitle.${kind}`)}
              </option>
            ))}
          </SelectField>
          <p id={kindHintId} className="text-sm text-muted-foreground">
            {t("serviceBook.fields.maintenanceKindHint")}
          </p>
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor={`${ID_PREFIX}-description`}>{t("serviceBook.fields.description")}</Label>
          <TextArea
            id={`${ID_PREFIX}-description`}
            rows={3}
            maxLength={DESCRIPTION_MAX_LENGTH}
            aria-invalid={errors.description ? true : undefined}
            aria-describedby={errors.description ? descriptionErrorId : undefined}
            {...form.register("description")}
          />
          {errors.description ? (
            <p id={descriptionErrorId} className="text-sm text-destructive">
              {errors.description.message}
            </p>
          ) : null}
        </div>
        <div className="sm:col-span-2">
          <FormField
            id={`${ID_PREFIX}-workshop`}
            maxLength={WORKSHOP_NAME_MAX_LENGTH}
            label={t("serviceBook.fields.workshopName")}
            error={errors.workshopName?.message}
            {...form.register("workshopName")}
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={isPending}>
          {isPending ? t("common.saving") : t("serviceBook.addEntry")}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t("common.cancel")}
        </Button>
      </div>
    </form>
  );
}
