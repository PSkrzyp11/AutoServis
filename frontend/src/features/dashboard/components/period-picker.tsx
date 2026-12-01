"use client";

import { CheckIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";

import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import {
  activePreset,
  type DashboardPeriod,
  PERIOD_PRESET_DAYS,
  type PeriodError,
  presetPeriod,
  validatePeriod,
} from "@/features/dashboard/period";
import type { DayKey } from "@/lib/day-keys";

type PeriodPickerProps = {
  period: DashboardPeriod;
  today: DayKey;
  onChange: (period: DashboardPeriod) => void;
};

export function PeriodPicker({ period, today, onChange }: PeriodPickerProps) {
  const t = useTranslations("dashboard");
  const formId = useId();
  const errorId = useId();
  const preset = activePreset(period, today);
  const [isCustom, setIsCustom] = useState(preset === null);
  const [from, setFrom] = useState(period.from);
  const [to, setTo] = useState(period.to);
  const [error, setError] = useState<PeriodError | null>(null);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validationError = validatePeriod(from, to);
    setError(validationError);
    if (validationError === null) {
      onChange({ from, to });
    }
  };

  return (
    <div className="grid gap-3">
      <div role="group" aria-label={t("periodLabel")} className="flex flex-wrap gap-2">
        {PERIOD_PRESET_DAYS.map((days) => {
          const isSelected = !isCustom && preset === days;
          return (
            <Button
              key={days}
              type="button"
              size="sm"
              variant={isSelected ? "secondary" : "outline"}
              aria-pressed={isSelected}
              onClick={() => {
                setIsCustom(false);
                setError(null);
                onChange(presetPeriod(days, today));
              }}
            >
              {isSelected ? <CheckIcon aria-hidden="true" className="stroke-3" /> : null}
              {t("presetDays", { days })}
            </Button>
          );
        })}
        <Button
          type="button"
          size="sm"
          variant={isCustom ? "secondary" : "outline"}
          aria-pressed={isCustom}
          aria-controls={isCustom ? formId : undefined}
          onClick={() => setIsCustom(true)}
        >
          {isCustom ? <CheckIcon aria-hidden="true" className="stroke-3" /> : null}
          {t("customRange")}
        </Button>
      </div>
      {isCustom ? (
        <form
          id={formId}
          method="post"
          noValidate
          onSubmit={submit}
          className="flex flex-wrap items-end gap-3"
          aria-describedby={error ? errorId : undefined}
        >
          <FormField
            id={`${formId}-from`}
            type="date"
            label={t("from")}
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
          <FormField
            id={`${formId}-to`}
            type="date"
            label={t("to")}
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
          <Button type="submit" size="sm">
            {t("apply")}
          </Button>
          {error ? (
            <p id={errorId} role="alert" className="basis-full text-sm text-destructive">
              {t(`periodErrors.${error}`)}
            </p>
          ) : null}
        </form>
      ) : null}
    </div>
  );
}
