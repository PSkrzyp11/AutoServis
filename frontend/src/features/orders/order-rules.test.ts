import { describe, expect, it } from "vitest";

import { canClaimOrder, canOperateOrder } from "@/features/orders/order-permissions";
import { currentProgressIndex, PROGRESS_STEPS } from "@/features/orders/order-progress";
import type { OrderStatus, UserRole } from "@/lib/api/types";

const ASSIGNED = { id: "mechanic-1" };

function viewer(role: UserRole, id = "mechanic-1") {
  return { id, role };
}

describe("currentProgressIndex", () => {
  it.each<[OrderStatus, number | null]>([
    ["RECEIVED", 0],
    ["DIAGNOSIS", 1],
    ["WAITING_FOR_APPROVAL", 2],
    ["WAITING_FOR_PARTS", 3],
    ["IN_PROGRESS", 3],
    ["READY", 4],
    ["COMPLETED", 5],
    ["CANCELLED", null],
  ])("maps %s to step %s", (status, expected) => {
    expect(currentProgressIndex(status)).toBe(expected);
  });

  it("shows six client facing steps", () => {
    expect(PROGRESS_STEPS).toHaveLength(6);
  });
});

describe("canOperateOrder", () => {
  it.each<[string, UserRole, string, { id: string } | null, boolean]>([
    ["manager on any order", "MANAGER", "manager-1", ASSIGNED, true],
    ["admin on any order", "ADMIN", "admin-1", ASSIGNED, true],
    ["assigned mechanic", "MECHANIC", "mechanic-1", ASSIGNED, true],
    ["mechanic on unassigned order", "MECHANIC", "mechanic-2", null, true],
    ["other mechanic", "MECHANIC", "mechanic-2", ASSIGNED, false],
    ["client", "CLIENT", "client-1", null, false],
  ])("%s", (_label, role, id, mechanic, expected) => {
    expect(canOperateOrder({ status: "DIAGNOSIS", mechanic }, viewer(role, id))).toBe(expected);
  });

  it("blocks closed orders and unknown viewers", () => {
    expect(canOperateOrder({ status: "COMPLETED", mechanic: null }, viewer("MANAGER"))).toBe(false);
    expect(canOperateOrder({ status: "RECEIVED", mechanic: null }, undefined)).toBe(false);
  });
});

describe("canClaimOrder", () => {
  it("lets staff take open unassigned orders only", () => {
    expect(canClaimOrder({ status: "RECEIVED", mechanic: null }, viewer("MECHANIC"))).toBe(true);
    expect(canClaimOrder({ status: "RECEIVED", mechanic: ASSIGNED }, viewer("MECHANIC"))).toBe(
      false,
    );
    expect(canClaimOrder({ status: "CANCELLED", mechanic: null }, viewer("MECHANIC"))).toBe(false);
    expect(canClaimOrder({ status: "RECEIVED", mechanic: null }, viewer("ADMIN"))).toBe(false);
  });
});
