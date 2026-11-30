"use client";

import { PlusIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useRef, useState } from "react";

import { ConfirmButton } from "@/components/confirm-button";
import { FormField } from "@/components/form-field";
import { SelectField } from "@/components/native-select";
import { StatusMessage } from "@/components/status-message";
import { Button } from "@/components/ui/button";
import { useSaveEstimateItems, useSendEstimate } from "@/features/estimates/api";
import { EstimateTotals } from "@/features/estimates/components/estimate-summary";
import { PartPicker } from "@/features/estimates/components/part-picker";
import {
  type DraftErrors,
  type DraftLine,
  isLineValid,
  isSameDraft,
  type LineErrors,
  MAX_ESTIMATE_LINES,
  missingStock,
  newLaborLine,
  newPartLine,
  pricedValidLines,
  sendBlocker,
  toDraftLines,
  toItemsPayload,
  toLaborVatRate,
  toPricedLine,
  validateDraft,
} from "@/features/estimates/estimate-draft";
import { estimateTotals, lineAmounts } from "@/features/estimates/estimate-pricing";
import { useStaffWorkshop } from "@/features/workshop-panel/api";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";
import { useFormatQuantity } from "@/hooks/use-format-quantity";
import { useUnsavedChangesWarning } from "@/hooks/use-unsaved-changes-warning";
import { type StaffEstimate, type StaffOrderDetail, VAT_RATES } from "@/lib/api/types";
import { formatCurrency, formatNumber } from "@/lib/format";

const FALLBACK_LABOR_RATE = "0";

function DraftLineFields({
  line,
  errors,
  disabled,
  onChange,
  onRemove,
}: {
  line: DraftLine;
  errors: LineErrors;
  disabled: boolean;
  onChange: (line: DraftLine) => void;
  onRemove: () => void;
}) {
  const t = useTranslations();
  const formatQuantity = useFormatQuantity();
  const idPrefix = `estimate-line-${line.key}`;
  const shortage = missingStock(line);
  const amounts = isLineValid(line) ? lineAmounts(toPricedLine(line)) : null;
  const errorText = (key: keyof LineErrors) => {
    const code = errors[key];
    return code ? t(`estimates.validation.${code}`) : undefined;
  };

  return (
    <li className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_7rem_8rem_7rem] sm:items-start">
      {line.type === "LABOR" ? (
        <FormField
          id={`${idPrefix}-name`}
          label={t("estimates.editor.laborName")}
          value={line.name}
          maxLength={200}
          disabled={disabled}
          error={errorText("name")}
          onChange={(event) => onChange({ ...line, name: event.target.value })}
        />
      ) : (
        <div className="grid gap-1">
          <span className="text-sm font-medium">{line.name}</span>
          <span className="text-xs text-muted-foreground">
            {line.stockQuantity === null
              ? t("estimates.itemTypes.PART")
              : t("estimates.editor.inStock", {
                  stock: formatQuantity(line.stockQuantity, line.unit),
                })}
          </span>
        </div>
      )}
      <FormField
        id={`${idPrefix}-quantity`}
        inputMode="decimal"
        label={
          line.type === "LABOR"
            ? t("estimates.editor.hours")
            : t("estimates.editor.quantityIn", { unit: t(`units.${line.unit}`) })
        }
        value={line.quantity}
        disabled={disabled}
        error={errorText("quantity")}
        onChange={(event) => onChange({ ...line, quantity: event.target.value })}
      />
      <FormField
        id={`${idPrefix}-price`}
        inputMode="decimal"
        label={t("estimates.editor.unitPriceNet")}
        value={line.unitPriceNet}
        disabled={disabled}
        error={errorText("unitPriceNet")}
        onChange={(event) => onChange({ ...line, unitPriceNet: event.target.value })}
      />
      {line.type === "LABOR" ? (
        <SelectField
          id={`${idPrefix}-vat`}
          label={t("estimates.columns.vat")}
          value={line.vatRate}
          disabled={disabled}
          onChange={(event) => onChange({ ...line, vatRate: toLaborVatRate(event.target.value) })}
        >
          {VAT_RATES.map((rate) => (
            <option key={rate} value={rate}>
              {t("estimates.vatRate", { rate })}
            </option>
          ))}
        </SelectField>
      ) : (
        <div className="grid gap-1 text-sm">
          <span className="font-medium">{t("estimates.columns.vat")}</span>
          <span>{t("estimates.vatRate", { rate: formatNumber(line.vatRate) })}</span>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-4">
        <div className="grid gap-1 text-sm">
          <span className="tabular-nums">
            {amounts
              ? t("estimates.editor.lineAmounts", {
                  net: formatCurrency(amounts.net),
                  gross: formatCurrency(amounts.gross),
                })
              : t("estimates.editor.lineIncomplete")}
          </span>
          {shortage !== null && line.type === "PART" ? (
            <span className="text-destructive">
              {t("estimates.editor.shortage", { missing: formatQuantity(shortage, line.unit) })}
            </span>
          ) : null}
        </div>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={disabled}
          aria-label={t("estimates.editor.removeLine", {
            name: line.name.trim() === "" ? t("estimates.itemTypes.LABOR") : line.name,
          })}
          onClick={onRemove}
        >
          <Trash2Icon aria-hidden="true" />
          {t("common.delete")}
        </Button>
      </div>
    </li>
  );
}

export function EstimateEditor({
  estimate,
  order,
  workshopId,
}: {
  estimate: StaffEstimate;
  order: StaffOrderDetail;
  workshopId: string;
}) {
  const t = useTranslations("estimates");
  const errorMessage = useApiErrorMessage();
  const workshop = useStaffWorkshop(workshopId);
  const saveItems = useSaveEstimateItems(workshopId, order.id);
  const sendEstimate = useSendEstimate(workshopId, order.id);
  const [lines, setLines] = useState<DraftLine[]>(() => toDraftLines(estimate));
  const [errors, setErrors] = useState<DraftErrors>({});
  const nextKey = useRef(0);
  const isDirty = !isSameDraft(lines, toDraftLines(estimate));
  const isBusy = saveItems.isPending || sendEstimate.isPending;
  const canAddLine = lines.length < MAX_ESTIMATE_LINES;
  const totals = estimateTotals(pricedValidLines(lines));
  const mutationError = saveItems.error ?? sendEstimate.error;
  const blocker = sendBlocker(order, lines.length);
  useUnsavedChangesWarning(isDirty);

  const createKey = () => {
    nextKey.current += 1;
    return `new-${nextKey.current}`;
  };

  const updateLine = (updated: DraftLine) =>
    setLines((previous) => previous.map((line) => (line.key === updated.key ? updated : line)));

  const removeLine = (key: string) =>
    setLines((previous) => previous.filter((line) => line.key !== key));

  const validate = (): boolean => {
    const draftErrors = validateDraft(lines);
    setErrors(draftErrors);
    return Object.keys(draftErrors).length === 0;
  };

  const save = async (): Promise<boolean> => {
    if (!validate()) {
      return false;
    }
    sendEstimate.reset();
    await saveItems.mutateAsync({ estimateId: estimate.id, payload: toItemsPayload(lines) });
    return true;
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    save().catch(() => undefined);
  };

  const send = async () => {
    const saved = isDirty ? await save() : validate();
    if (saved) {
      saveItems.reset();
      await sendEstimate.mutateAsync(estimate.id);
    }
  };

  return (
    <form method="post" noValidate className="grid gap-4" onSubmit={onSubmit}>
      {lines.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("editor.empty")}</p>
      ) : (
        <ul aria-label={t("editor.linesLabel")} className="grid gap-3">
          {lines.map((line) => (
            <DraftLineFields
              key={line.key}
              line={line}
              errors={errors[line.key] ?? {}}
              disabled={isBusy}
              onChange={updateLine}
              onRemove={() => removeLine(line.key)}
            />
          ))}
        </ul>
      )}
      <div className="grid gap-4 rounded-lg border border-dashed p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
        <PartPicker
          workshopId={workshopId}
          disabled={isBusy || !canAddLine}
          onPick={(part) => setLines((previous) => [...previous, newPartLine(part, createKey())])}
        />
        <Button
          type="button"
          variant="outline"
          className="sm:mt-6"
          disabled={isBusy || !canAddLine || workshop.isPending}
          onClick={() =>
            setLines((previous) => [
              ...previous,
              newLaborLine(workshop.data?.labor_rate_net ?? FALLBACK_LABOR_RATE, createKey()),
            ])
          }
        >
          <PlusIcon aria-hidden="true" />
          {t("editor.addLabor")}
        </Button>
      </div>
      {canAddLine ? null : (
        <StatusMessage
          tone="info"
          message={t("editor.limitReached", { max: MAX_ESTIMATE_LINES })}
        />
      )}
      <EstimateTotals totals={totals} />
      {blocker === "notInDiagnosis" || blocker === "needsDiagnosis" ? (
        <StatusMessage tone="info" message={t(`editor.sendBlocked.${blocker}`)} />
      ) : null}
      {mutationError ? <StatusMessage tone="error" message={errorMessage(mutationError)} /> : null}
      {saveItems.isSuccess && !isDirty ? (
        <StatusMessage tone="success" message={t("editor.saved")} />
      ) : null}
      {isDirty ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("editor.unsaved")}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="outline" disabled={isBusy || !isDirty}>
          {saveItems.isPending ? t("editor.saving") : t("editor.save")}
        </Button>
        <ConfirmButton
          label={t("editor.send")}
          question={t("editor.sendQuestion", { total: formatCurrency(totals.totalGross) })}
          confirmLabel={t("editor.confirmSend")}
          dismissLabel={t("editor.notYet")}
          triggerVariant="default"
          confirmVariant="default"
          disabled={isBusy || blocker !== null}
          onConfirm={() => {
            send().catch(() => undefined);
          }}
        />
      </div>
    </form>
  );
}
