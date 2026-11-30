"use client";

import { Popover } from "@base-ui/react/popover";
import { BellIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { StatusMessage } from "@/components/status-message";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  useLatestNotifications,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useUnreadNotificationCount,
} from "@/features/notifications/api";
import {
  describeNotification,
  type NotificationContent,
} from "@/features/notifications/notification-content";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";
import { Link } from "@/i18n/navigation";
import type { AppNotification } from "@/lib/api/types";
import { formatDateTime, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

const MAX_BADGE_COUNT = 9;

function useNotificationText(): (content: NotificationContent) => string {
  const t = useTranslations("notifications");
  const tStatus = useTranslations("orderStatus");
  const tMaintenance = useTranslations("maintenanceKind");
  return (content) => {
    switch (content.kind) {
      case "orderOpened":
        return t("orderOpened", {
          number: content.orderNumber,
          vehicle: content.vehicle,
          workshop: content.workshop,
        });
      case "orderStatusChanged":
        return t("orderStatusChanged", {
          number: content.orderNumber,
          vehicle: content.vehicle,
          status: tStatus(content.status),
        });
      case "orderAssigned":
        return t("orderAssigned", {
          number: content.orderNumber,
          vehicle: content.vehicle,
          assignedBy: content.assignedBy,
        });
      case "estimateAccepted":
      case "estimateRejected":
        return t(content.kind, {
          number: content.orderNumber,
          vehicle: content.vehicle,
          decidedBy: content.decidedBy,
        });
      case "orderMessage":
        return t("orderMessage", {
          number: content.orderNumber,
          vehicle: content.vehicle,
          author: content.author,
        });
      case "lowStock":
        return t("lowStock", {
          part: content.partName,
          sku: content.sku,
          quantity: formatNumber(content.quantity),
          minimum: formatNumber(content.minQuantity),
        });
      case "maintenanceDue":
        return t(content.overdue ? "maintenanceOverdue" : "maintenanceDueSoon", {
          maintenance: tMaintenance(content.maintenanceKind),
          vehicle: content.vehicle,
        });
    }
  };
}

function NotificationItem({
  notification,
  onOpen,
}: {
  notification: AppNotification;
  onOpen: (notification: AppNotification) => void;
}) {
  const t = useTranslations("notifications");
  const text = useNotificationText();
  const content = describeNotification(notification);
  const isUnread = notification.read_at === null;

  const className = cn(
    "grid w-full gap-1 rounded-md p-2 text-left text-sm hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
    isUnread ? "bg-primary/5" : "",
  );
  const body = (
    <>
      <span className={isUnread ? "font-medium" : ""}>
        {isUnread ? <span className="sr-only">{t("unread")} </span> : null}
        {text(content)}
      </span>
      <time dateTime={notification.created_at} className="text-xs text-muted-foreground">
        {formatDateTime(notification.created_at)}
      </time>
    </>
  );

  return (
    <li>
      <Link href={content.href} onClick={() => onOpen(notification)} className={className}>
        {body}
      </Link>
    </li>
  );
}

export function NotificationBell() {
  const t = useTranslations("notifications");
  const errorMessage = useApiErrorMessage();
  const [open, setOpen] = useState(false);
  const unread = useUnreadNotificationCount();
  const latest = useLatestNotifications(open);
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();
  const count = unread.data?.unread_count ?? 0;

  const openNotification = (notification: AppNotification) => {
    if (notification.read_at === null) {
      markRead.mutate(notification.id);
    }
    setOpen(false);
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={t("bellLabel", { count })}
        className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "relative")}
      >
        <BellIcon aria-hidden="true" />
        {count > 0 ? (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[0.625rem] leading-4 font-semibold text-white tabular-nums"
          >
            {count > MAX_BADGE_COUNT ? `${MAX_BADGE_COUNT}+` : count}
          </span>
        ) : null}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          side="bottom"
          align="end"
          sideOffset={8}
          collisionPadding={16}
          className="z-50"
        >
          <Popover.Popup className="grid w-80 max-w-[calc(100vw-2rem)] grid-cols-[minmax(0,1fr)] gap-2 rounded-lg border bg-popover p-3 text-popover-foreground shadow-md outline-none">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <Popover.Title className="font-semibold">{t("title")}</Popover.Title>
              {count > 0 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-auto py-1 whitespace-normal"
                  disabled={markAllRead.isPending}
                  onClick={() => markAllRead.mutate()}
                >
                  {t("markAllRead")}
                </Button>
              ) : null}
            </div>
            {latest.isError ? (
              <StatusMessage tone="error" message={errorMessage(latest.error)} />
            ) : null}
            {latest.isPending ? (
              <p role="status" className="text-sm text-muted-foreground">
                {t("loading")}
              </p>
            ) : null}
            {latest.data?.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("empty")}</p>
            ) : null}
            {latest.data && latest.data.items.length > 0 ? (
              <ul className="grid max-h-96 gap-1 overflow-y-auto" aria-label={t("listLabel")}>
                {latest.data.items.map((notification) => (
                  <NotificationItem
                    key={notification.id}
                    notification={notification}
                    onOpen={openNotification}
                  />
                ))}
              </ul>
            ) : null}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
