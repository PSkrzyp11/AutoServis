"use client";

import { ArrowLeftIcon, PhoneIcon } from "lucide-react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";

import { SectionCard } from "@/components/section-card";
import { StatusMessage } from "@/components/status-message";
import { ChatPanel } from "@/features/chat/components/chat-panel";
import { ClientInvoiceSection } from "@/features/invoices/components/client-invoice-section";
import { ClientEstimateSection } from "@/features/estimates/components/client-estimate-section";
import { useClientOrder } from "@/features/orders/api";
import { OrderHistory } from "@/features/orders/components/order-history";
import { OrderProgressSteps } from "@/features/orders/components/order-progress-steps";
import { OrderStatusBadge } from "@/features/orders/components/order-status-badge";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";
import { Link } from "@/i18n/navigation";
import type { ClientOrderDetail } from "@/lib/api/types";
import { formatDateTime, formatNumber } from "@/lib/format";

function OrderSummary({ order }: { order: ClientOrderDetail }) {
  const t = useTranslations("clientOrders");
  return (
    <SectionCard title={t("details")}>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">{t("workshop")}</dt>
          <dd className="font-medium">
            <Link
              href={{ pathname: "/workshops/[slug]", params: { slug: order.workshop.slug } }}
              className="underline-offset-4 hover:underline"
            >
              {order.workshop.name}
            </Link>
          </dd>
          <dd>
            {order.workshop.street}, {order.workshop.city}
          </dd>
          <dd>
            <a
              href={`tel:${order.workshop.phone.replaceAll(" ", "")}`}
              className="inline-flex items-center gap-1 underline-offset-4 hover:underline"
            >
              <PhoneIcon aria-hidden="true" className="size-3.5" />
              {t("call", { phone: order.workshop.phone })}
            </a>
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t("vehicle")}</dt>
          <dd>
            {order.vehicle.make} {order.vehicle.model}{" "}
            <span className="font-mono">{order.vehicle.plate_number}</span>
          </dd>
        </div>
        {order.intake_mileage_km === null ? null : (
          <div>
            <dt className="text-muted-foreground">{t("intakeMileage")}</dt>
            <dd className="tabular-nums">
              {t("mileageValue", { km: formatNumber(order.intake_mileage_km) })}
            </dd>
          </div>
        )}
        <div>
          <dt className="text-muted-foreground">{t("visit")}</dt>
          <dd>
            {order.service.name}, {formatDateTime(order.appointment_start_at)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t("mechanic")}</dt>
          <dd>{order.mechanic?.full_name ?? t("noMechanic")}</dd>
        </div>
        {order.problem_description ? (
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground">{t("problemTitle")}</dt>
            <dd className="whitespace-pre-line">{order.problem_description}</dd>
          </div>
        ) : null}
      </dl>
    </SectionCard>
  );
}

export function ClientOrderDetailView() {
  const t = useTranslations();
  const errorMessage = useApiErrorMessage();
  const { orderId } = useParams<{ orderId: string }>();
  const order = useClientOrder(orderId);

  return (
    <div className="grid gap-6">
      <Link
        href="/orders"
        className="inline-flex items-center gap-1 justify-self-start text-sm underline-offset-4 hover:underline"
      >
        <ArrowLeftIcon aria-hidden="true" className="size-4" />
        {t("clientOrders.back")}
      </Link>
      {order.isError ? <StatusMessage tone="error" message={errorMessage(order.error)} /> : null}
      {order.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("common.loading")}
        </p>
      ) : null}
      {order.data ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold">
              {t("clientOrders.orderNumber", { number: order.data.number })}
            </h1>
            <OrderStatusBadge status={order.data.status} />
          </div>
          {order.data.status === "CANCELLED" ? (
            <StatusMessage tone="info" message={t("clientOrders.cancelled")} />
          ) : (
            <OrderProgressSteps status={order.data.status} />
          )}
          <SectionCard title={t("clientOrders.diagnosisTitle")}>
            <p className="text-sm whitespace-pre-line">
              {order.data.diagnosis ?? t("clientOrders.diagnosisPending")}
            </p>
          </SectionCard>
          <ClientInvoiceSection order={order.data} />
          <ClientEstimateSection order={order.data} />
          <ChatPanel
            target={{ kind: "client", orderId: order.data.id }}
            description={t("chat.clientDescription")}
          />
          <OrderSummary order={order.data} />
          <SectionCard title={t("orderHistory.title")}>
            <OrderHistory entries={order.data.history} />
          </SectionCard>
        </>
      ) : null}
    </div>
  );
}
