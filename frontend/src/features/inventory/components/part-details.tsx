"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";

import { FormField } from "@/components/form-field";
import { SelectField } from "@/components/native-select";
import { StatusMessage } from "@/components/status-message";
import { TextArea } from "@/components/text-area";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  MOVEMENTS_PAGE_SIZE,
  usePartMovements,
  useRecordMovement,
  useUpdatePart,
} from "@/features/inventory/api";
import { PartEditor } from "@/features/inventory/components/part-editor";
import {
  EMPTY_MOVEMENT_DRAFT,
  MOVEMENT_NOTE_MAX_LENGTH,
  type MovementDraft,
  type MovementDraftErrors,
  toMovementPayload,
  toPartDraft,
  toPartUpdatePayload,
  validateMovementDraft,
} from "@/features/inventory/part-form";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";
import { useFormatQuantity } from "@/hooks/use-format-quantity";
import { Link } from "@/i18n/navigation";
import { MANUAL_MOVEMENT_REASONS, type Part } from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";

function MovementForm({ part, workshopId }: { part: Part; workshopId: string }) {
  const t = useTranslations("inventory.movementForm");
  const errorMessage = useApiErrorMessage();
  const recordMovement = useRecordMovement(workshopId, part.id);
  const [draft, setDraft] = useState<MovementDraft>(EMPTY_MOVEMENT_DRAFT);
  const [errors, setErrors] = useState<MovementDraftErrors>({});
  const idPrefix = `movement-${part.id}`;
  const errorText = (key: keyof MovementDraft) => {
    const code = errors[key];
    return code ? t(`errors.${code}`) : undefined;
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validationErrors = validateMovementDraft(draft);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length === 0) {
      recordMovement.mutate(toMovementPayload(draft), {
        onSuccess: () => setDraft({ ...EMPTY_MOVEMENT_DRAFT, reason: draft.reason }),
      });
    }
  };

  return (
    <form method="post" noValidate className="grid gap-3" onSubmit={onSubmit}>
      <h4 className="text-sm font-semibold">{t("title")}</h4>
      <div className="grid gap-3 sm:grid-cols-[12rem_10rem]">
        <SelectField
          id={`${idPrefix}-reason`}
          label={t("reason")}
          value={draft.reason}
          onChange={(event) => {
            const reason = MANUAL_MOVEMENT_REASONS.find((value) => value === event.target.value);
            if (reason) {
              setDraft({ ...draft, reason });
            }
          }}
        >
          {MANUAL_MOVEMENT_REASONS.map((reason) => (
            <option key={reason} value={reason}>
              {t(`reasons.${reason}`)}
            </option>
          ))}
        </SelectField>
        <FormField
          id={`${idPrefix}-quantity`}
          inputMode="decimal"
          label={draft.reason === "DELIVERY" ? t("deliveredQuantity") : t("correction")}
          value={draft.quantity}
          error={errorText("quantity")}
          onChange={(event) => setDraft({ ...draft, quantity: event.target.value })}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${idPrefix}-note`}>
          {draft.reason === "CORRECTION" ? t("noteRequiredLabel") : t("noteLabel")}
        </Label>
        <TextArea
          id={`${idPrefix}-note`}
          rows={2}
          maxLength={MOVEMENT_NOTE_MAX_LENGTH}
          value={draft.note}
          aria-invalid={errors.note ? true : undefined}
          aria-describedby={errors.note ? `${idPrefix}-note-error` : undefined}
          onChange={(event) => setDraft({ ...draft, note: event.target.value })}
        />
        {errors.note ? (
          <p id={`${idPrefix}-note-error`} className="text-sm text-destructive">
            {errorText("note")}
          </p>
        ) : null}
      </div>
      {recordMovement.isError ? (
        <StatusMessage tone="error" message={errorMessage(recordMovement.error)} />
      ) : null}
      {recordMovement.isSuccess ? <StatusMessage tone="success" message={t("saved")} /> : null}
      <Button type="submit" className="justify-self-start" disabled={recordMovement.isPending}>
        {t("submit")}
      </Button>
    </form>
  );
}

function MovementHistory({ part, workshopId }: { part: Part; workshopId: string }) {
  const t = useTranslations();
  const errorMessage = useApiErrorMessage();
  const formatQuantity = useFormatQuantity();
  const [offset, setOffset] = useState(0);
  const movements = usePartMovements(workshopId, part.id, offset);
  const total = movements.data?.total ?? 0;

  return (
    <div className="grid gap-2">
      <h4 className="text-sm font-semibold">{t("inventory.history.title")}</h4>
      {movements.isError ? (
        <StatusMessage tone="error" message={errorMessage(movements.error)} />
      ) : null}
      {movements.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("common.loading")}
        </p>
      ) : null}
      {movements.data?.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("inventory.history.empty")}</p>
      ) : null}
      {movements.data && movements.data.items.length > 0 ? (
        <ol className="grid gap-2">
          {movements.data.items.map((movement) => {
            const isIncrease = !movement.delta.startsWith("-");
            return (
              <li key={movement.id} className="grid gap-0.5 rounded-md border px-3 py-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">
                    {t(`inventory.reasons.${movement.reason}`)}{" "}
                    <span className={isIncrease ? "tabular-nums" : "text-destructive tabular-nums"}>
                      {isIncrease ? "+" : ""}
                      {formatQuantity(movement.delta, part.unit)}
                    </span>
                  </span>
                  <time dateTime={movement.created_at} className="text-muted-foreground">
                    {formatDateTime(movement.created_at)}
                  </time>
                </div>
                <span className="text-muted-foreground">
                  {t("inventory.history.after", {
                    quantity: formatQuantity(movement.quantity_after, part.unit),
                  })}
                  {movement.created_by
                    ? ` · ${t("inventory.history.by", { name: movement.created_by.full_name })}`
                    : null}
                </span>
                {movement.order_id ? (
                  <Link
                    href={{
                      pathname: "/panel/orders/[orderId]",
                      params: { orderId: movement.order_id },
                    }}
                    className="justify-self-start underline-offset-4 hover:underline"
                  >
                    {t("inventory.history.order")}
                  </Link>
                ) : null}
                {movement.note ? (
                  <span className="whitespace-pre-line">{movement.note}</span>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : null}
      {total > MOVEMENTS_PAGE_SIZE ? (
        <nav aria-label={t("common.pagination")} className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={offset === 0}
            onClick={() => setOffset(Math.max(0, offset - MOVEMENTS_PAGE_SIZE))}
          >
            {t("inventory.history.newer")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={offset + MOVEMENTS_PAGE_SIZE >= total}
            onClick={() => setOffset(offset + MOVEMENTS_PAGE_SIZE)}
          >
            {t("inventory.history.older")}
          </Button>
        </nav>
      ) : null}
    </div>
  );
}

export function PartDetails({
  part,
  workshopId,
  canManage,
}: {
  part: Part;
  workshopId: string;
  canManage: boolean;
}) {
  const t = useTranslations();
  const errorMessage = useApiErrorMessage();
  const updatePart = useUpdatePart(workshopId);
  const [isEditing, setIsEditing] = useState(false);

  return (
    <div className="grid gap-6 py-2 lg:grid-cols-2">
      <MovementHistory part={part} workshopId={workshopId} />
      {canManage ? (
        <div className="grid content-start gap-6">
          {part.is_active ? <MovementForm part={part} workshopId={workshopId} /> : null}
          {isEditing ? (
            <div className="grid gap-3">
              <h4 className="text-sm font-semibold">{t("inventory.editTitle")}</h4>
              <PartEditor
                idPrefix={`part-${part.id}`}
                initialDraft={toPartDraft(part)}
                isNew={false}
                submitLabel={t("common.save")}
                isPending={updatePart.isPending}
                error={updatePart.error}
                onCancel={() => setIsEditing(false)}
                onSubmit={(draft) =>
                  updatePart.mutate(
                    { partId: part.id, payload: toPartUpdatePayload(draft) },
                    { onSuccess: () => setIsEditing(false) },
                  )
                }
              />
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => setIsEditing(true)}>
                {t("inventory.edit")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={updatePart.isPending}
                onClick={() =>
                  updatePart.mutate({ partId: part.id, payload: { is_active: !part.is_active } })
                }
              >
                {part.is_active ? t("common.deactivate") : t("common.activate")}
              </Button>
            </div>
          )}
          {updatePart.isError && !isEditing ? (
            <StatusMessage tone="error" message={errorMessage(updatePart.error)} />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
