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

  it("describes estimate decisions for the workshop", () => {
    const notification = {
      ...BASE,
      type: "ESTIMATE_DECIDED",
      payload: {
        order_id: "order-3",
        order_number: 19,
        workshop_id: "workshop-1",
        vehicle: "Kia Ceed, WN4521A",
        estimate_version: 2,
        accepted: false,
        decided_by: "Agnieszka Krawczyk",
        on_behalf: false,
      },
    } satisfies AppNotification;

    expect(describeNotification(notification)).toEqual({
      kind: "estimateRejected",
      orderNumber: 19,
      vehicle: "Kia Ceed, WN4521A",
      decidedBy: "Agnieszka Krawczyk",
      href: { pathname: "/panel/orders/[orderId]", params: { orderId: "order-3" } },
    });
  });

  it("links low stock alerts to the inventory", () => {
    const notification = {
      ...BASE,
      type: "LOW_STOCK",
      payload: {
        workshop_id: "workshop-1",
        part_id: "part-1",
        part_name: "Klocki hamulcowe przód",
        sku: "KLOCKI-PRZOD",
        unit: "SET",
        quantity: "1.00",
        min_quantity: "4.00",
      },
    } satisfies AppNotification;

    expect(describeNotification(notification)).toEqual({
      kind: "lowStock",
      partName: "Klocki hamulcowe przód",
      sku: "KLOCKI-PRZOD",
      quantity: "1.00",
      minQuantity: "4.00",
      href: { pathname: "/panel/inventory", query: { search: "KLOCKI-PRZOD" } },
    });
  });

  it("links new messages to the chat of the right side", () => {
    const message = (forStaff: boolean) =>
      ({
        ...BASE,
        type: "ORDER_MESSAGE",
        payload: {
          order_id: "order-5",
          order_number: 21,
          workshop_id: "workshop-1",
          vehicle: "Skoda Octavia, KR4F21C",
          author: "Ewa Grabowska",
          for_staff: forStaff,
        },
      }) satisfies AppNotification;

    expect(describeNotification(message(true))).toEqual({
      kind: "orderMessage",
      orderNumber: 21,
      vehicle: "Skoda Octavia, KR4F21C",
      author: "Ewa Grabowska",
      href: { pathname: "/panel/orders/[orderId]", params: { orderId: "order-5" } },
    });
    expect(describeNotification(message(false)).href).toEqual({
      pathname: "/orders/[orderId]",
      params: { orderId: "order-5" },
    });
  });

  it("links maintenance reminders to the service book", () => {
    const notification = {
      ...BASE,
      type: "MAINTENANCE_DUE",
      payload: {
        vehicle_id: "vehicle-1",
        vehicle: "Toyota Corolla, WA58213",
        kind: "OIL_CHANGE",
        state: "OVERDUE",
        due_on: "2026-10-15",
        due_mileage_km: 86800,
      },
    } satisfies AppNotification;

    expect(describeNotification(notification)).toEqual({
      kind: "maintenanceDue",
      maintenanceKind: "OIL_CHANGE",
      overdue: true,
      vehicle: "Toyota Corolla, WA58213",
      href: {
        pathname: "/vehicles/[vehicleId]/service-book",
        params: { vehicleId: "vehicle-1" },
      },
    });
  });
});
