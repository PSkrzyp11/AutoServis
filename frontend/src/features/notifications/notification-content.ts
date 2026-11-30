import type { AppNotification, OrderStatus } from "@/lib/api/types";

export type NotificationLink =
  | { pathname: "/orders/[orderId]"; params: { orderId: string } }
  | { pathname: "/panel/orders/[orderId]"; params: { orderId: string } };

export type NotificationContent =
  | {
      kind: "orderOpened";
      orderNumber: number;
      vehicle: string;
      workshop: string;
      href: NotificationLink;
    }
  | {
      kind: "orderStatusChanged";
      orderNumber: number;
      vehicle: string;
      status: OrderStatus;
      href: NotificationLink;
    }
  | {
      kind: "orderAssigned";
      orderNumber: number;
      vehicle: string;
      assignedBy: string;
      href: NotificationLink;
    };

export function describeNotification(notification: AppNotification): NotificationContent {
  const { payload } = notification;
  const orderId = payload.order_id;
  if (notification.type === "ORDER_ASSIGNED") {
    return {
      kind: "orderAssigned",
      orderNumber: payload.order_number,
      vehicle: payload.vehicle,
      assignedBy: notification.payload.assigned_by,
      href: { pathname: "/panel/orders/[orderId]", params: { orderId } },
    };
  }
  const href: NotificationLink = { pathname: "/orders/[orderId]", params: { orderId } };
  if (notification.payload.from_status === null) {
    return {
      kind: "orderOpened",
      orderNumber: payload.order_number,
      vehicle: payload.vehicle,
      workshop: notification.payload.workshop_name,
      href,
    };
  }
  return {
    kind: "orderStatusChanged",
    orderNumber: payload.order_number,
    vehicle: payload.vehicle,
    status: notification.payload.to_status,
    href,
  };
}
