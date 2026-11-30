import { describe, expect, it } from "vitest";

import {
  BOARD_COLUMNS,
  boardTargets,
  canDropOn,
  cancelledOrders,
  groupOrdersByColumn,
  moveOrderOnBoard,
  onlyAssignedTo,
} from "@/features/orders/order-board";
import { buildOrder } from "@/features/orders/order-test-data";
import type { StaffOrderSummary } from "@/lib/api/types";

describe("groupOrdersByColumn", () => {
  it("puts open and completed orders into their columns sorted by last change", () => {
    const later = buildOrder({ id: "later", number: 2, status_changed_at: "2026-11-30T10:00:00Z" });
    const earlier = buildOrder({
      id: "earlier",
      number: 3,
      status_changed_at: "2026-11-30T09:00:00Z",
    });
    const done = buildOrder({ id: "done", status: "COMPLETED" });
    const cancelled = buildOrder({ id: "cancelled", status: "CANCELLED" });

    const columns = groupOrdersByColumn([later, done, earlier, cancelled]);

    expect(Object.keys(columns)).toEqual([...BOARD_COLUMNS]);
    expect(columns.RECEIVED.map((order) => order.id)).toEqual(["earlier", "later"]);
    expect(columns.COMPLETED.map((order) => order.id)).toEqual(["done"]);
    expect(Object.values(columns).flat()).not.toContain(cancelled);
    expect(cancelledOrders([later, cancelled])).toEqual([cancelled]);
  });
});

describe("drop targets", () => {
  it("allows only board columns the server lists for the order", () => {
    const order = buildOrder({ allowed_transitions: ["DIAGNOSIS", "CANCELLED"] });

    expect(boardTargets(order)).toEqual(["DIAGNOSIS"]);
    expect(canDropOn(order, "DIAGNOSIS")).toBe(true);
    expect(canDropOn(order, "CANCELLED")).toBe(false);
    expect(canDropOn(order, "READY")).toBe(false);
    expect(canDropOn(order, "not-a-column")).toBe(false);
  });

  it("hides client approval until the diagnosis is saved", () => {
    const transitions: StaffOrderSummary["allowed_transitions"] = [
      "WAITING_FOR_APPROVAL",
      "CANCELLED",
    ];
    const withoutDiagnosis = buildOrder({ status: "DIAGNOSIS", allowed_transitions: transitions });
    const withDiagnosis = { ...withoutDiagnosis, has_diagnosis: true };

    expect(boardTargets(withoutDiagnosis)).toEqual([]);
    expect(canDropOn(withoutDiagnosis, "WAITING_FOR_APPROVAL")).toBe(false);
    expect(boardTargets(withDiagnosis)).toEqual(["WAITING_FOR_APPROVAL"]);
  });

  it("gives no targets when the user cannot operate the order", () => {
    expect(boardTargets(buildOrder({ allowed_transitions: [] }))).toEqual([]);
  });
});

describe("board helpers", () => {
  it("filters orders assigned to a person", () => {
    const mine = buildOrder({ id: "mine", mechanic: { id: "me", full_name: "Marek Kamiński" } });
    const unassigned = buildOrder({ id: "unassigned" });

    expect(onlyAssignedTo([mine, unassigned], "me")).toEqual([mine]);
  });

  it("moves an order optimistically and clears its transitions until the server answers", () => {
    const order = buildOrder();
    const other = buildOrder({ id: "order-2", number: 2 });
    const board = { items: [order, other], closed_since: "2026-11-23T08:00:00Z" };

    const moved = moveOrderOnBoard(board, order.id, "DIAGNOSIS", "2026-11-30T12:00:00Z");

    expect(moved.items[0]).toMatchObject({
      status: "DIAGNOSIS",
      status_changed_at: "2026-11-30T12:00:00Z",
      allowed_transitions: [],
    });
    expect(moved.items[1]).toBe(other);
    expect(board.items[0]?.status).toBe("RECEIVED");
  });
});
