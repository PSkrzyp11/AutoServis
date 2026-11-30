import type { OrderBoard, OrderStatus, StaffOrderSummary } from "@/lib/api/types";

export const BOARD_COLUMNS = [
  "RECEIVED",
  "DIAGNOSIS",
  "WAITING_FOR_APPROVAL",
  "WAITING_FOR_PARTS",
  "IN_PROGRESS",
  "READY",
  "COMPLETED",
] as const satisfies readonly OrderStatus[];

export type BoardColumn = (typeof BOARD_COLUMNS)[number];

export function isBoardColumn(status: OrderStatus | string): status is BoardColumn {
  return (BOARD_COLUMNS as readonly string[]).includes(status);
}

export function groupOrdersByColumn(
  orders: readonly StaffOrderSummary[],
): Record<BoardColumn, StaffOrderSummary[]> {
  const columns = Object.fromEntries(
    BOARD_COLUMNS.map((column) => [column, [] as StaffOrderSummary[]]),
  ) as Record<BoardColumn, StaffOrderSummary[]>;
  const ordered = [...orders].sort(
    (first, second) =>
      Date.parse(first.status_changed_at) - Date.parse(second.status_changed_at) ||
      first.number - second.number,
  );
  for (const order of ordered) {
    if (isBoardColumn(order.status)) {
      columns[order.status].push(order);
    }
  }
  return columns;
}

export function cancelledOrders(orders: readonly StaffOrderSummary[]): StaffOrderSummary[] {
  return orders.filter((order) => order.status === "CANCELLED");
}

export const STATUS_REQUIRING_DIAGNOSIS = "WAITING_FOR_APPROVAL" satisfies BoardColumn;

function isReachable(order: StaffOrderSummary, column: BoardColumn): boolean {
  const blockedByDiagnosis = column === STATUS_REQUIRING_DIAGNOSIS && !order.has_diagnosis;
  return order.allowed_transitions.includes(column) && !blockedByDiagnosis;
}

export function boardTargets(order: StaffOrderSummary): BoardColumn[] {
  return BOARD_COLUMNS.filter((column) => isReachable(order, column));
}

export function canDropOn(order: StaffOrderSummary, column: string): boolean {
  return isBoardColumn(column) && isReachable(order, column);
}

export function onlyAssignedTo(
  orders: readonly StaffOrderSummary[],
  userId: string,
): StaffOrderSummary[] {
  return orders.filter((order) => order.mechanic?.id === userId);
}

export function moveOrderOnBoard(
  board: OrderBoard,
  orderId: string,
  status: OrderStatus,
  changedAt: string,
): OrderBoard {
  return {
    ...board,
    items: board.items.map((order) =>
      order.id === orderId
        ? { ...order, status, status_changed_at: changedAt, allowed_transitions: [] }
        : order,
    ),
  };
}
