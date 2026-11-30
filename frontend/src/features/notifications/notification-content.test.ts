import { describe, expect, it } from "vitest";

import { describeNotification } from "@/features/notifications/notification-content";
import type { AppNotification } from "@/lib/api/types";

const BASE = {
  id: "notification-1",
  read_at: null,
  created_at: "2026-11-30T08:00:00Z",
};

function statusChanged(fromStatus: "RECEIVED" | null, toStatus: "RECEIVED" | "READY") {
  return {
    ...BASE,
    type: "ORDER_STATUS_CHANGED",
    payload: {
      order_id: "order-1",
      order_number: 17,
      workshop_name: "Auto Serwis Mokotów",
      vehicle: "Toyota Corolla, WA58213",
      from_status: fromStatus,
      to_status: toStatus,
    },
  } satisfies AppNotification;
}

describe("describeNotification", () => {
  it("describes an opened order for the client", () => {
    expect(describeNotification(statusChanged(null, "RECEIVED"))).toEqual({
      kind: "orderOpened",
      orderNumber: 17,
      vehicle: "Toyota Corolla, WA58213",
      workshop: "Auto Serwis Mokotów",
      href: { pathname: "/orders/[orderId]", params: { orderId: "order-1" } },
    });
  });

  it("describes a status change for the client", () => {
    expect(describeNotification(statusChanged("RECEIVED", "READY"))).toMatchObject({
      kind: "orderStatusChanged",
      status: "READY",
      href: { pathname: "/orders/[orderId]" },
    });
  });

  it("links assigned orders to the workshop panel", () => {
    const notification = {
      ...BASE,
      type: "ORDER_ASSIGNED",
      payload: {
        order_id: "order-2",
        order_number: 18,
        workshop_id: "workshop-1",
        vehicle: "Skoda Octavia, WE3K721",
        assigned_by: "Tomasz Wiśniewski",
      },
    } satisfies AppNotification;

    expect(describeNotification(notification)).toEqual({
      kind: "orderAssigned",
      orderNumber: 18,
      vehicle: "Skoda Octavia, WE3K721",
      assignedBy: "Tomasz Wiśniewski",
      href: { pathname: "/panel/orders/[orderId]", params: { orderId: "order-2" } },
    });
  });
});
