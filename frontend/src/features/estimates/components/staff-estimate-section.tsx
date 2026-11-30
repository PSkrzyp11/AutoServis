"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";

import { SectionCard } from "@/components/section-card";
import { StatusMessage } from "@/components/status-message";
import { TextArea } from "@/components/text-area";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  useCreateEstimate,
  useRecordEstimateDecision,
  useStaffEstimates,
} from "@/features/estimates/api";
import { EstimateEditor } from "@/features/estimates/components/estimate-editor";
import { EstimateStatusBadge } from "@/features/estimates/components/estimate-status-badge";
import {
  EstimateItemsTable,
  EstimateTotals,
  totalsOf,
} from "@/features/estimates/components/estimate-summary";
import { canDraftEstimate, isOpenEstimate } from "@/features/estimates/estimate-draft";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";
import type { EstimateDecision, StaffEstimate, StaffOrderDetail } from "@/lib/api/types";
import { formatCurrency, formatDateTime } from "@/lib/format";

const DECISION_NOTE_MAX_LENGTH = 500;
const DECISIONS: readonly EstimateDecision[] = ["ACCEPT", "REJECT"];

function PhoneDecisionForm({
  estimate,
  order,
  workshopId,
}: {
  estimate: StaffEstimate;
  order: StaffOrderDetail;
  workshopId: string;
}) {
  const t = useTranslations("estimates.phoneDecision");
  const errorMessage = useApiErrorMessage();
  const recordDecision = useRecordEstimateDecision(workshopId, order.id);
  const [decision, setDecision] = useState<EstimateDecision | null>(null);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<{ decision?: boolean; note?: boolean }>({});

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = note.trim();
    const nextErrors = { decision: decision === null, note: trimmed.length === 0 };
    setErrors(nextErrors);
    if (decision !== null && trimmed.length > 0) {
      recordDecision.mutate({ estimateId: estimate.id, payload: { decision, note: trimmed } });
    }
  };

  return (
    <form method="post" noValidate className="grid gap-3 rounded-lg border p-3" onSubmit={onSubmit}>
      <fieldset
        className="grid gap-2"
        aria-describedby={errors.decision ? "phone-decision-error" : undefined}
      >
        <legend className="mb-1 text-sm font-medium">{t("title")}</legend>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
        <div className="flex flex-wrap gap-4">
          {DECISIONS.map((option) => (
            <label key={option} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="phone-decision"
                value={option}
                checked={decision === option}
                onChange={() => setDecision(option)}
              />
              {t(`options.${option}`)}
            </label>
          ))}
        </div>
        {errors.decision ? (
          <p id="phone-decision-error" className="text-sm text-destructive">
            {t("decisionRequired")}
          </p>
        ) : null}
      </fieldset>
      <div className="grid gap-2">
        <Label htmlFor="phone-decision-note">{t("noteLabel")}</Label>
        <TextArea
          id="phone-decision-note"
          rows={2}
          maxLength={DECISION_NOTE_MAX_LENGTH}
          value={note}
          aria-invalid={errors.note ? true : undefined}
          aria-describedby={errors.note ? "phone-decision-note-error" : undefined}
          onChange={(event) => setNote(event.target.value)}
        />
        {errors.note ? (
          <p id="phone-decision-note-error" className="text-sm text-destructive">
            {t("noteRequired")}
          </p>
        ) : null}
      </div>
      {recordDecision.isError ? (
        <StatusMessage tone="error" message={errorMessage(recordDecision.error)} />
      ) : null}
      <Button type="submit" className="justify-self-start" disabled={recordDecision.isPending}>
        {t("submit")}
      </Button>
    </form>
  );
}

function SentEstimate({
  estimate,
  order,
  workshopId,
  canManage,
}: {
  estimate: StaffEstimate;
  order: StaffOrderDetail;
  workshopId: string;
  canManage: boolean;
}) {
  const t = useTranslations("estimates");
  return (
    <div className="grid gap-4">
      <StatusMessage
        tone="info"
        message={t("staff.waitingForClient", {
          date: estimate.sent_at ? formatDateTime(estimate.sent_at) : "",
        })}
      />
      <EstimateItemsTable
        items={estimate.items}
        caption={t("versionTitle", { version: estimate.version })}
        showStock
      />
      <EstimateTotals totals={totalsOf(estimate)} />
      {canManage ? (
        <PhoneDecisionForm estimate={estimate} order={order} workshopId={workshopId} />
      ) : null}
    </div>
  );
}

function DecisionDetails({ estimate }: { estimate: StaffEstimate }) {
  const t = useTranslations("estimates");
  if (estimate.decided_at === null) {
    return null;
  }
  return (
    <p className="text-sm text-muted-foreground">
      {t(estimate.decided_on_behalf ? "staff.decidedOnBehalf" : "staff.decidedByClient", {
        date: formatDateTime(estimate.decided_at),
        person: estimate.decided_by?.full_name ?? "",
      })}
      {estimate.decision_note ? ` ${t("staff.note", { note: estimate.decision_note })}` : null}
    </p>
  );
}

function EstimateArchive({ estimates }: { estimates: readonly StaffEstimate[] }) {
  const t = useTranslations("estimates");
  if (estimates.length === 0) {
    return null;
  }
  return (
    <div className="grid gap-2">
      <h3 className="text-sm font-semibold">{t("staff.previousVersions")}</h3>
      <ul className="grid gap-2">
        {estimates.map((estimate) => (
          <li key={estimate.id} className="rounded-lg border">
            <details className="group">
              <summary className="flex cursor-pointer flex-wrap items-center gap-2 px-3 py-2 text-sm">
                <span className="font-medium">
                  {t("versionTitle", { version: estimate.version })}
                </span>
                <EstimateStatusBadge status={estimate.status} />
                <span className="ml-auto tabular-nums">{formatCurrency(estimate.total_gross)}</span>
              </summary>
              <div className="grid gap-3 border-t p-3">
                <DecisionDetails estimate={estimate} />
                <EstimateItemsTable
                  items={estimate.items}
                  caption={t("versionTitle", { version: estimate.version })}
                />
                <EstimateTotals totals={totalsOf(estimate)} />
              </div>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}

function OpenEstimate({
  estimate,
  order,
  workshopId,
  canOperate,
  canManage,
}: {
  estimate: StaffEstimate;
  order: StaffOrderDetail;
  workshopId: string;
  canOperate: boolean;
  canManage: boolean;
}) {
  const t = useTranslations("estimates");
  if (estimate.status === "SENT") {
    return (
      <SentEstimate
        estimate={estimate}
        order={order}
        workshopId={workshopId}
        canManage={canManage}
      />
    );
  }
  if (canOperate) {
    return (
      <EstimateEditor key={estimate.id} estimate={estimate} order={order} workshopId={workshopId} />
    );
  }
  return (
    <div className="grid gap-4">
      <StatusMessage tone="info" message={t("staff.draftReadOnly")} />
      <EstimateItemsTable
        items={estimate.items}
        caption={t("versionTitle", { version: estimate.version })}
        showStock
      />
      <EstimateTotals totals={totalsOf(estimate)} />
    </div>
  );
}

export function StaffEstimateSection({
  order,
  workshopId,
  canOperate,
  canManage,
}: {
  order: StaffOrderDetail;
  workshopId: string;
  canOperate: boolean;
  canManage: boolean;
}) {
  const t = useTranslations("estimates");
  const errorMessage = useApiErrorMessage();
  const estimates = useStaffEstimates(workshopId, order.id);
  const createEstimate = useCreateEstimate(workshopId, order.id);
  const sorted = [...(estimates.data ?? [])].sort(
    (first, second) => second.version - first.version,
  );
  const openEstimate = sorted.find(isOpenEstimate);
  const archived = sorted.filter((estimate) => !isOpenEstimate(estimate));
  const lastRejected = archived[0]?.status === "REJECTED";
  const canCreate = canOperate && openEstimate === undefined && canDraftEstimate(order.status);

  return (
    <SectionCard title={t("title")} description={t("staff.description")}>
      {estimates.isError ? (
        <StatusMessage tone="error" message={errorMessage(estimates.error)} />
      ) : null}
      {estimates.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("loading")}
        </p>
      ) : null}
      {openEstimate ? (
        <div className="grid gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">
              {t("versionTitle", { version: openEstimate.version })}
            </h3>
            <EstimateStatusBadge status={openEstimate.status} />
          </div>
          <OpenEstimate
            estimate={openEstimate}
            order={order}
            workshopId={workshopId}
            canOperate={canOperate}
            canManage={canManage}
          />
        </div>
      ) : null}
      {estimates.isSuccess && openEstimate === undefined && !canCreate && sorted.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("staff.none")}</p>
      ) : null}
      {canCreate ? (
        <div className="grid gap-2">
          <p className="text-sm text-muted-foreground">
            {lastRejected ? t("staff.rejectedHint") : t("staff.createHint")}
          </p>
          {createEstimate.isError ? (
            <StatusMessage tone="error" message={errorMessage(createEstimate.error)} />
          ) : null}
          <Button
            className="justify-self-start"
            disabled={createEstimate.isPending}
            onClick={() => createEstimate.mutate()}
          >
            {lastRejected ? t("staff.createNextVersion") : t("staff.create")}
          </Button>
        </div>
      ) : null}
      <EstimateArchive estimates={archived} />
    </SectionCard>
  );
}
