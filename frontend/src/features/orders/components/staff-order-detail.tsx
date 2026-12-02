"use client";

import { ArrowLeftIcon, MailIcon, PhoneIcon } from "lucide-react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { ConfirmButton } from "@/components/confirm-button";
import { LoadingState } from "@/components/loading-state";
import { SelectField } from "@/components/native-select";
import { SectionCard } from "@/components/section-card";
import { StatusMessage } from "@/components/status-message";
import { TextArea } from "@/components/text-area";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useCurrentUser } from "@/features/auth/api";
import { ChatPanel } from "@/features/chat/components/chat-panel";
import { StaffEstimateSection } from "@/features/estimates/components/staff-estimate-section";
import { StaffInvoiceCard } from "@/features/invoices/components/staff-invoice-card";
import { StaffVehicleHistoryCard } from "@/features/service-book/components/staff-vehicle-history";
import {
  useAssignMechanic,
  useChangeOrderStatus,
  useClaimOrder,
  useSaveDiagnosis,
  useStaffOrder,
} from "@/features/orders/api";
import { OrderHistory } from "@/features/orders/components/order-history";
import { OrderStatusBadge } from "@/features/orders/components/order-status-badge";
import { isEstimateDrivenStatus } from "@/features/orders/order-board";
import { canClaimOrder, canOperateOrder } from "@/features/orders/order-permissions";
import { isClosedStatus } from "@/features/orders/order-progress";
import { useWorkshopMembers } from "@/features/workshop-panel/api";
import { usePanelWorkshop } from "@/features/workshop-panel/components/panel-shell";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";
import { Link } from "@/i18n/navigation";
import type { OrderStatus, StaffOrderDetail } from "@/lib/api/types";
import { formatDateTime, formatNumber, formatTimeOfDay } from "@/lib/format";

const DIAGNOSIS_MAX_LENGTH = 5000;
const NOTE_MAX_LENGTH = 500;
const UNASSIGNED_VALUE = "";
const COMPLETED_STATUS = "COMPLETED" satisfies OrderStatus;

function OrderInfo({ order }: { order: StaffOrderDetail }) {
  const t = useTranslations("orderDetail");
  const { appointment, client, vehicle } = order;
  return (
    <SectionCard title={t("infoTitle")}>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">{t("vehicle")}</dt>
          <dd>
            {vehicle.make} {vehicle.model} ({vehicle.production_year}){" "}
            <span className="font-mono">{vehicle.plate_number}</span>
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t("intakeMileage")}</dt>
          <dd className="tabular-nums">
            {order.intake_mileage_km === null
              ? t("notRecorded")
              : t("mileageValue", { km: formatNumber(order.intake_mileage_km) })}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t("service")}</dt>
          <dd>{order.service.name}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t("client")}</dt>
          <dd className="font-medium">{client.full_name}</dd>
          {client.phone ? (
            <dd>
              <a
                href={`tel:${client.phone.replaceAll(" ", "")}`}
                className="inline-flex items-center gap-1 underline-offset-4 hover:underline"
              >
                <PhoneIcon aria-hidden="true" className="size-3.5" />
                {client.phone}
              </a>
            </dd>
          ) : null}
          <dd>
            <a
              href={`mailto:${client.email}`}
              className="inline-flex items-center gap-1 break-all underline-offset-4 hover:underline"
            >
              <MailIcon aria-hidden="true" className="size-3.5" />
              {client.email}
            </a>
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t("appointment")}</dt>
          <dd>
            {formatDateTime(appointment.start_at)}–{formatTimeOfDay(appointment.end_at)}
          </dd>
          <dd className="text-muted-foreground">
            {t("bay")}: {appointment.bay_name}
          </dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-muted-foreground">{t("problem")}</dt>
          <dd className="whitespace-pre-line">
            {appointment.problem_description ?? t("noProblem")}
          </dd>
        </div>
      </dl>
    </SectionCard>
  );
}

function DiagnosisForm({
  order,
  workshopId,
  editable,
}: {
  order: StaffOrderDetail;
  workshopId: string;
  editable: boolean;
}) {
  const t = useTranslations("orderDetail");
  const errorMessage = useApiErrorMessage();
  const saveDiagnosis = useSaveDiagnosis(workshopId, order.id);
  const [diagnosis, setDiagnosis] = useState(order.diagnosis ?? "");
  const [showEmptyError, setShowEmptyError] = useState(false);

  return (
    <SectionCard title={t("diagnosisTitle")} description={t("diagnosisHint")}>
      <form
        method="post"
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = diagnosis.trim();
          setShowEmptyError(trimmed.length === 0);
          if (trimmed.length > 0) {
            saveDiagnosis.mutate(trimmed);
          }
        }}
      >
        <Label htmlFor="order-diagnosis">{t("diagnosisLabel")}</Label>
        <TextArea
          id="order-diagnosis"
          rows={6}
          maxLength={DIAGNOSIS_MAX_LENGTH}
          value={diagnosis}
          readOnly={!editable}
          aria-invalid={showEmptyError ? true : undefined}
          aria-describedby={showEmptyError ? "order-diagnosis-error" : undefined}
          onChange={(event) => setDiagnosis(event.target.value)}
        />
        {showEmptyError ? (
          <p id="order-diagnosis-error" className="text-sm text-destructive">
            {t("diagnosisRequired")}
          </p>
        ) : null}
        {saveDiagnosis.isError ? (
          <StatusMessage tone="error" message={errorMessage(saveDiagnosis.error)} />
        ) : null}
        {saveDiagnosis.isSuccess ? (
          <StatusMessage tone="success" message={t("diagnosisSaved")} />
        ) : null}
        {editable ? (
          <Button type="submit" className="justify-self-start" disabled={saveDiagnosis.isPending}>
            {t("saveDiagnosis")}
          </Button>
        ) : null}
      </form>
    </SectionCard>
  );
}

function StatusActions({
  order,
  workshopId,
  editable,
}: {
  order: StaffOrderDetail;
  workshopId: string;
  editable: boolean;
}) {
  const t = useTranslations();
  const errorMessage = useApiErrorMessage();
  const changeStatus = useChangeOrderStatus(workshopId);
  const [note, setNote] = useState("");
  const forwardTargets = order.allowed_transitions.filter((status) => status !== "CANCELLED");
  const canCancel = order.allowed_transitions.includes("CANCELLED");
  const unpaidInvoice = order.invoice?.status === "ISSUED" ? order.invoice : null;

  const move = (status: OrderStatus) =>
    changeStatus.mutate(
      {
        orderId: order.id,
        change: {
          status,
          expected_status: order.status,
          note: note.trim().length > 0 ? note.trim() : null,
        },
      },
      { onSuccess: () => setNote("") },
    );

  return (
    <SectionCard title={t("orderDetail.statusTitle")}>
      <div className="flex items-center gap-2">
        <OrderStatusBadge status={order.status} />
        <span className="text-sm text-muted-foreground">
          {t("orderBoard.inStatusSince", { date: formatDateTime(order.status_changed_at) })}
        </span>
      </div>
      {isClosedStatus(order.status) ? (
        <p className="text-sm text-muted-foreground">{t("orderDetail.closed")}</p>
      ) : null}
      {!isClosedStatus(order.status) && !editable ? (
        <p className="text-sm text-muted-foreground">{t("orderDetail.noTransitions")}</p>
      ) : null}
      {editable && order.allowed_transitions.length > 0 ? (
        <>
          <div className="grid gap-2">
            <Label htmlFor="status-note">{t("orderDetail.noteLabel")}</Label>
            <TextArea
              id="status-note"
              rows={2}
              maxLength={NOTE_MAX_LENGTH}
              value={note}
              aria-describedby="status-note-hint"
              onChange={(event) => setNote(event.target.value)}
            />
            <p id="status-note-hint" className="text-xs text-muted-foreground">
              {t("orderDetail.noteHint")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {forwardTargets.map((status) =>
              status === COMPLETED_STATUS && unpaidInvoice ? (
                <ConfirmButton
                  key={status}
                  label={t("orderDetail.moveTo", { status: t(`orderStatus.${status}`) })}
                  question={t("orderDetail.completeUnpaidQuestion", {
                    number: unpaidInvoice.number,
                  })}
                  confirmLabel={t("orderDetail.completeAnyway")}
                  dismissLabel={t("orderDetail.notYet")}
                  triggerVariant="default"
                  confirmVariant="default"
                  disabled={changeStatus.isPending}
                  onConfirm={() => move(status)}
                />
              ) : (
                <Button
                  key={status}
                  size="sm"
                  disabled={changeStatus.isPending}
                  onClick={() => move(status)}
                >
                  {t("orderDetail.moveTo", { status: t(`orderStatus.${status}`) })}
                </Button>
              ),
            )}
            {canCancel ? (
              <ConfirmButton
                label={t("orderDetail.cancelOrder")}
                question={t("orderDetail.cancelQuestion", { number: order.number })}
                confirmLabel={t("common.confirmCancel")}
                dismissLabel={t("common.keep")}
                disabled={changeStatus.isPending}
                onConfirm={() => move("CANCELLED")}
              />
            ) : null}
          </div>
        </>
      ) : null}
      {editable && unpaidInvoice && forwardTargets.includes(COMPLETED_STATUS) ? (
        <StatusMessage
          tone="info"
          message={t("orderDetail.unpaidInvoice", { number: unpaidInvoice.number })}
        />
      ) : null}
      {editable && isEstimateDrivenStatus(order.status) ? (
        <StatusMessage tone="info" message={t(`orderDetail.estimateDriven.${order.status}`)} />
      ) : null}
      {changeStatus.isError ? (
        <StatusMessage tone="error" message={errorMessage(changeStatus.error)} />
      ) : null}
      {changeStatus.isSuccess ? (
        <StatusMessage tone="success" message={t("orderDetail.statusChanged")} />
      ) : null}
    </SectionCard>
  );
}

function MechanicCard({
  order,
  workshopId,
  canManage,
}: {
  order: StaffOrderDetail;
  workshopId: string;
  canManage: boolean;
}) {
  const t = useTranslations("orderDetail");
  const errorMessage = useApiErrorMessage();
  const { data: user } = useCurrentUser();
  const members = useWorkshopMembers(workshopId);
  const assignMechanic = useAssignMechanic(workshopId, order.id);
  const claimOrder = useClaimOrder(workshopId);
  const closed = isClosedStatus(order.status);
  const mutationError = assignMechanic.error ?? claimOrder.error;

  return (
    <SectionCard title={t("mechanicTitle")}>
      {canManage && !closed ? (
        <SelectField
          id="order-mechanic"
          label={t("assignLabel")}
          value={order.mechanic?.id ?? UNASSIGNED_VALUE}
          disabled={assignMechanic.isPending || members.isPending}
          onChange={(event) =>
            assignMechanic.mutate(
              event.target.value === UNASSIGNED_VALUE ? null : event.target.value,
            )
          }
        >
          <option value={UNASSIGNED_VALUE}>{t("unassigned")}</option>
          {(members.data ?? []).map((member) => (
            <option key={member.user_id} value={member.user_id}>
              {member.full_name}
            </option>
          ))}
        </SelectField>
      ) : (
        <p className="text-sm">{order.mechanic?.full_name ?? t("unassigned")}</p>
      )}
      {!canManage && canClaimOrder(order, user) ? (
        <Button
          size="sm"
          className="justify-self-start"
          disabled={claimOrder.isPending}
          onClick={() => claimOrder.mutate(order.id)}
        >
          {t("claim")}
        </Button>
      ) : null}
      {mutationError ? <StatusMessage tone="error" message={errorMessage(mutationError)} /> : null}
      {assignMechanic.isSuccess || claimOrder.isSuccess ? (
        <StatusMessage tone="success" message={t("assigned")} />
      ) : null}
    </SectionCard>
  );
}

export function StaffOrderDetailView() {
  const t = useTranslations();
  const errorMessage = useApiErrorMessage();
  const { orderId } = useParams<{ orderId: string }>();
  const { workshop, canManage } = usePanelWorkshop();
  const { data: user } = useCurrentUser();
  const order = useStaffOrder(workshop.id, orderId);

  return (
    <div className="grid gap-6">
      <Link
        href="/panel/orders"
        className="inline-flex items-center gap-1 justify-self-start text-sm underline-offset-4 hover:underline"
      >
        <ArrowLeftIcon aria-hidden="true" className="size-4" />
        {t("orderDetail.back")}
      </Link>
      {order.isError ? <StatusMessage tone="error" message={errorMessage(order.error)} /> : null}
      {order.isPending ? <LoadingState label={t("common.loading")} /> : null}
      {order.data ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-xl font-semibold">
              {t("orderBoard.orderNumber", { number: order.data.number })}
            </h2>
            <OrderStatusBadge status={order.data.status} />
          </div>
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start 3xl:grid-cols-[20rem_minmax(0,1fr)_20rem]">
            <div className="grid gap-6 max-xl:contents 3xl:col-start-2 3xl:row-start-1">
              <DiagnosisForm
                key={order.data.id}
                order={order.data}
                workshopId={workshop.id}
                editable={canOperateOrder(order.data, user)}
              />
              <StaffEstimateSection
                order={order.data}
                workshopId={workshop.id}
                canOperate={canOperateOrder(order.data, user)}
                canManage={canManage}
              />
              <StaffInvoiceCard order={order.data} workshopId={workshop.id} canManage={canManage} />
              <ChatPanel
                target={{ kind: "staff", workshopId: workshop.id, orderId: order.data.id }}
                description={t("chat.staffDescription")}
              />
            </div>
            <aside className="grid gap-6 max-xl:contents 3xl:contents">
              <div className="contents 3xl:col-start-1 3xl:row-start-1 3xl:grid 3xl:gap-6">
                <div className="grid max-xl:-order-3 xl:order-1">
                  <OrderInfo order={order.data} />
                </div>
                <div className="grid max-xl:order-1 xl:order-4">
                  <SectionCard title={t("orderHistory.title")}>
                    <OrderHistory entries={order.data.history} />
                  </SectionCard>
                </div>
              </div>
              <div className="contents 3xl:col-start-3 3xl:row-start-1 3xl:grid 3xl:gap-6">
                <div className="grid max-xl:-order-2 xl:order-2">
                  <StatusActions
                    order={order.data}
                    workshopId={workshop.id}
                    editable={canOperateOrder(order.data, user)}
                  />
                </div>
                <div className="grid max-xl:-order-1 xl:order-3">
                  <MechanicCard order={order.data} workshopId={workshop.id} canManage={canManage} />
                </div>
                <div className="grid max-xl:order-2 xl:order-5">
                  <StaffVehicleHistoryCard workshopId={workshop.id} orderId={order.data.id} />
                </div>
              </div>
            </aside>
          </div>
        </>
      ) : null}
    </div>
  );
}
