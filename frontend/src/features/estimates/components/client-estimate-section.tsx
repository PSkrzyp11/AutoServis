"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";

import { ConfirmButton } from "@/components/confirm-button";
import { SectionCard } from "@/components/section-card";
import { StatusMessage } from "@/components/status-message";
import { TextArea } from "@/components/text-area";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useAcceptEstimate, useClientEstimates, useRejectEstimate } from "@/features/estimates/api";
import { ClientEstimateStatusBadge } from "@/features/estimates/components/estimate-status-badge";
import {
  EstimateItemsTable,
  EstimateTotals,
  totalsOf,
} from "@/features/estimates/components/estimate-summary";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";
import type { ClientOrderDetail, Estimate } from "@/lib/api/types";
import { formatCurrency, formatDateTime } from "@/lib/format";

const REJECTION_REASON_MAX_LENGTH = 500;

function RejectionForm({
  estimate,
  orderId,
  onCancel,
}: {
  estimate: Estimate;
  orderId: string;
  onCancel: () => void;
}) {
  const t = useTranslations("estimates.client");
  const errorMessage = useApiErrorMessage();
  const rejectEstimate = useRejectEstimate(orderId);
  const [reason, setReason] = useState("");

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = reason.trim();
    rejectEstimate.mutate({ estimateId: estimate.id, reason: trimmed === "" ? null : trimmed });
  };

  return (
    <form method="post" noValidate className="grid gap-3 rounded-lg border p-3" onSubmit={onSubmit}>
      <Label htmlFor="estimate-rejection-reason">{t("reasonLabel")}</Label>
      <TextArea
        id="estimate-rejection-reason"
        rows={3}
        maxLength={REJECTION_REASON_MAX_LENGTH}
        value={reason}
        aria-describedby="estimate-rejection-hint"
        onChange={(event) => setReason(event.target.value)}
      />
      <p id="estimate-rejection-hint" className="text-xs text-muted-foreground">
        {t("reasonHint")}
      </p>
      {rejectEstimate.isError ? (
        <StatusMessage tone="error" message={errorMessage(rejectEstimate.error)} />
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="destructive" disabled={rejectEstimate.isPending}>
          {t("confirmReject")}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t("back")}
        </Button>
      </div>
    </form>
  );
}

function PendingEstimate({ estimate, orderId }: { estimate: Estimate; orderId: string }) {
  const t = useTranslations("estimates");
  const errorMessage = useApiErrorMessage();
  const acceptEstimate = useAcceptEstimate(orderId);
  const [isRejecting, setIsRejecting] = useState(false);
  const total = formatCurrency(estimate.total_gross);

  return (
    <div className="grid gap-4">
      <p className="text-sm">{t("client.pendingIntro")}</p>
      <EstimateItemsTable
        items={estimate.items}
        caption={t("versionTitle", { version: estimate.version })}
      />
      <EstimateTotals totals={totalsOf(estimate)} />
      {acceptEstimate.isError ? (
        <StatusMessage tone="error" message={errorMessage(acceptEstimate.error)} />
      ) : null}
      {isRejecting ? (
        <RejectionForm
          estimate={estimate}
          orderId={orderId}
          onCancel={() => setIsRejecting(false)}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <ConfirmButton
            label={t("client.accept", { total })}
            question={t("client.acceptQuestion", { total })}
            confirmLabel={t("client.confirmAccept")}
            dismissLabel={t("client.back")}
            triggerVariant="default"
            confirmVariant="default"
            disabled={acceptEstimate.isPending}
            onConfirm={() => acceptEstimate.mutate(estimate.id)}
          />
          <Button
            variant="outline"
            size="sm"
            disabled={acceptEstimate.isPending}
            onClick={() => setIsRejecting(true)}
          >
            {t("client.reject")}
          </Button>
        </div>
      )}
    </div>
  );
}

function DecidedEstimate({ estimate }: { estimate: Estimate }) {
  const t = useTranslations("estimates");
  return (
    <li className="rounded-lg border">
      <details>
        <summary className="flex cursor-pointer flex-wrap items-center gap-2 px-3 py-2 text-sm">
          <span className="font-medium">{t("versionTitle", { version: estimate.version })}</span>
          <ClientEstimateStatusBadge status={estimate.status} />
          <span className="ml-auto tabular-nums">{formatCurrency(estimate.total_gross)}</span>
        </summary>
        <div className="grid gap-3 border-t p-3">
          {estimate.decided_at ? (
            <p className="text-sm text-muted-foreground">
              {t(estimate.status === "ACCEPTED" ? "client.acceptedOn" : "client.rejectedOn", {
                date: formatDateTime(estimate.decided_at),
              })}
              {estimate.decided_on_behalf ? ` ${t("client.byPhone")}` : null}
            </p>
          ) : null}
          <EstimateItemsTable
            items={estimate.items}
            caption={t("versionTitle", { version: estimate.version })}
          />
          <EstimateTotals totals={totalsOf(estimate)} />
        </div>
      </details>
    </li>
  );
}

export function ClientEstimateSection({ order }: { order: ClientOrderDetail }) {
  const t = useTranslations("estimates");
  const errorMessage = useApiErrorMessage();
  const estimates = useClientEstimates(order.id);
  const sorted = [...(estimates.data ?? [])].sort(
    (first, second) => second.version - first.version,
  );
  const pending = sorted.find(
    (estimate) => estimate.status === "SENT" && order.status === "WAITING_FOR_APPROVAL",
  );
  const decided = sorted.filter((estimate) => estimate.status !== "SENT");

  return (
    <SectionCard title={t("title")}>
      {estimates.isError ? (
        <StatusMessage tone="error" message={errorMessage(estimates.error)} />
      ) : null}
      {estimates.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("loading")}
        </p>
      ) : null}
      {estimates.isSuccess && sorted.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("client.none")}</p>
      ) : null}
      {pending ? (
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">{t("versionTitle", { version: pending.version })}</h3>
            <ClientEstimateStatusBadge status={pending.status} />
          </div>
          <PendingEstimate key={pending.id} estimate={pending} orderId={order.id} />
        </div>
      ) : null}
      {decided.length > 0 ? (
        <div className="grid gap-2">
          <h3 className="text-sm font-semibold">{t("client.history")}</h3>
          <ul className="grid gap-2">
            {decided.map((estimate) => (
              <DecidedEstimate key={estimate.id} estimate={estimate} />
            ))}
          </ul>
        </div>
      ) : null}
    </SectionCard>
  );
}
