import { isClosedStatus } from "@/features/orders/order-progress";
import type { OrderStatus, UserRole } from "@/lib/api/types";

type OrderOwnership = {
  status: OrderStatus;
  mechanic: { id: string } | null;
};

type Viewer = {
  id: string;
  role: UserRole;
};

const ROLES_OPERATING_ANY_ORDER: readonly UserRole[] = ["MANAGER", "ADMIN"];

export function canOperateOrder(order: OrderOwnership, viewer: Viewer | undefined): boolean {
  if (viewer === undefined || isClosedStatus(order.status)) {
    return false;
  }
  if (ROLES_OPERATING_ANY_ORDER.includes(viewer.role)) {
    return true;
  }
  return viewer.role === "MECHANIC" && (order.mechanic === null || order.mechanic.id === viewer.id);
}

export function canClaimOrder(order: OrderOwnership, viewer: Viewer | undefined): boolean {
  return (
    viewer !== undefined &&
    (viewer.role === "MECHANIC" || viewer.role === "MANAGER") &&
    order.mechanic === null &&
    !isClosedStatus(order.status)
  );
}
