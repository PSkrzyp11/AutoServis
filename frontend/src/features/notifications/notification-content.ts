import { INVENTORY_SEARCH_PARAM } from "@/features/inventory/query-keys";
import type { AppNotification, MaintenanceKind, OrderStatus } from "@/lib/api/types";

export type NotificationLink =
  | { pathname: "/orders/[orderId]"; params: { orderId: string } }
  | { pathname: "/panel/orders/[orderId]"; params: { orderId: string } }
  | { pathname: "/panel/inventory"; query: Record<typeof INVENTORY_SEARCH_PARAM, string> }
  | { pathname: "/vehicles/[vehicleId]/service-book"; params: { vehicleId: string } };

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
    }
  | {
      kind: "estimateAccepted" | "estimateRejected";
      orderNumber: number;
      vehicle: string;
      decidedBy: string;
      href: NotificationLink;
    }
  | {
      kind: "orderMessage";
      orderNumber: number;
      vehicle: string;
      author: string;
      href: NotificationLink;
    }
  | {
      kind: "lowStock";
      partName: string;
      sku: string;
      quantity: string;
      minQuantity: string;
      href: NotificationLink;
    }
  | {
      kind: "maintenanceDue";
      maintenanceKind: MaintenanceKind;
      overdue: boolean;
      vehicle: string;
      href: NotificationLink;
    };

function staffOrderLink(orderId: string): NotificationLink {
  return { pathname: "/panel/orders/[orderId]", params: { orderId } };
}

export function describeNotification(notification: AppNotification): NotificationContent {
  switch (notification.type) {
    case "ORDER_ASSIGNED":
      return {
        kind: "orderAssigned",
        orderNumber: notification.payload.order_number,
        vehicle: notification.payload.vehicle,
        assignedBy: notification.payload.assigned_by,
        href: staffOrderLink(notification.payload.order_id),
      };
    case "ESTIMATE_DECIDED":
      return {
        kind: notification.payload.accepted ? "estimateAccepted" : "estimateRejected",
        orderNumber: notification.payload.order_number,
        vehicle: notification.payload.vehicle,
        decidedBy: notification.payload.decided_by,
        href: staffOrderLink(notification.payload.order_id),
      };
    case "ORDER_MESSAGE": {
      const { payload } = notification;
      return {
        kind: "orderMessage",
        orderNumber: payload.order_number,
        vehicle: payload.vehicle,
        author: payload.author,
        href: payload.for_staff
          ? staffOrderLink(payload.order_id)
          : { pathname: "/orders/[orderId]", params: { orderId: payload.order_id } },
      };
    }
    case "LOW_STOCK":
      return {
        kind: "lowStock",
        partName: notification.payload.part_name,
        sku: notification.payload.sku,
        quantity: notification.payload.quantity,
        minQuantity: notification.payload.min_quantity,
        href: {
          pathname: "/panel/inventory",
          query: { [INVENTORY_SEARCH_PARAM]: notification.payload.sku },
        },
      };
    case "MAINTENANCE_DUE":
      return {
        kind: "maintenanceDue",
        maintenanceKind: notification.payload.kind,
        overdue: notification.payload.state === "OVERDUE",
        vehicle: notification.payload.vehicle,
        href: {
          pathname: "/vehicles/[vehicleId]/service-book",
          params: { vehicleId: notification.payload.vehicle_id },
        },
      };
    case "ORDER_STATUS_CHANGED": {
      const { payload } = notification;
      const href: NotificationLink = {
        pathname: "/orders/[orderId]",
        params: { orderId: payload.order_id },
      };
      if (payload.from_status === null) {
        return {
          kind: "orderOpened",
          orderNumber: payload.order_number,
          vehicle: payload.vehicle,
          workshop: payload.workshop_name,
          href,
        };
      }
      return {
        kind: "orderStatusChanged",
        orderNumber: payload.order_number,
        vehicle: payload.vehicle,
        status: payload.to_status,
        href,
      };
    }
  }
}
