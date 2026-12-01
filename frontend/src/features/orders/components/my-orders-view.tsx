"use client";

import { ClipboardListIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { LoadingState } from "@/components/loading-state";
import { PageHeader } from "@/components/page-header";
import { StatusMessage } from "@/components/status-message";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useMyOrders } from "@/features/orders/api";
import { OrderProgressSteps } from "@/features/orders/components/order-progress-steps";
import { OrderStatusBadge } from "@/features/orders/components/order-status-badge";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";
import { Link } from "@/i18n/navigation";
import type { ClientOrder, OrderScope } from "@/lib/api/types";
import { formatDate } from "@/lib/format";

const SCOPES: readonly OrderScope[] = ["active", "closed"];

function OrderCard({ order }: { order: ClientOrder }) {
  const t = useTranslations("clientOrders");
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
            <ClipboardListIcon aria-hidden="true" className="size-5" />
            <Link
              href={{ pathname: "/orders/[orderId]", params: { orderId: order.id } }}
              className="underline-offset-4 hover:underline"
            >
              {t("orderNumber", { number: order.number })}
            </Link>
            <OrderStatusBadge status={order.status} />
          </h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <OrderProgressSteps status={order.status} />
        <dl className="grid gap-2 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">{t("workshop")}</dt>
            <dd>{order.workshop.name}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("vehicle")}</dt>
            <dd>
              {order.vehicle.make} {order.vehicle.model}{" "}
              <span className="font-mono">{order.vehicle.plate_number}</span>
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t("visit")}</dt>
            <dd>
              {order.service.name}, {formatDate(order.appointment_start_at)}
            </dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}

export function MyOrdersView() {
  const t = useTranslations("clientOrders");
  const errorMessage = useApiErrorMessage();
  const [scope, setScope] = useState<OrderScope>("active");
  const orders = useMyOrders(scope);

  return (
    <div className="grid gap-6">
      <PageHeader title={t("title")} description={t("description")} />
      <div role="group" aria-label={t("tabsLabel")} className="flex gap-2">
        {SCOPES.map((item) => (
          <Button
            key={item}
            variant={scope === item ? "secondary" : "ghost"}
            aria-pressed={scope === item}
            onClick={() => setScope(item)}
          >
            {t(item)}
          </Button>
        ))}
      </div>
      {orders.isError ? <StatusMessage tone="error" message={errorMessage(orders.error)} /> : null}
      {orders.isPending ? <LoadingState label={t("loading")} /> : null}
      {orders.data?.items.length === 0 ? (
        <EmptyState
          icon={ClipboardListIcon}
          title={scope === "active" ? t("emptyActive") : t("emptyClosed")}
        />
      ) : null}
      {orders.data && orders.data.items.length > 0 ? (
        <ul className="grid gap-4" aria-label={t("listLabel")}>
          {orders.data.items.map((order) => (
            <li key={order.id}>
              <OrderCard order={order} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
