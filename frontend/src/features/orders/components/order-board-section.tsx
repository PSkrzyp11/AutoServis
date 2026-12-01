"use client";

import {
  type Announcements,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { ClipboardListIcon, GripVerticalIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { LoadingState } from "@/components/loading-state";
import { NativeSelect } from "@/components/native-select";
import { StatusMessage } from "@/components/status-message";
import { Button, buttonVariants } from "@/components/ui/button";
import { useCurrentUser } from "@/features/auth/api";
import { useChangeOrderStatus, useOrderBoard } from "@/features/orders/api";
import { columnKeyboardCoordinates } from "@/features/orders/board-keyboard";
import { OrderStatusBadge } from "@/features/orders/components/order-status-badge";
import {
  BOARD_COLUMNS,
  type BoardColumn,
  boardTargets,
  canDropOn,
  cancelledOrders,
  groupOrdersByColumn,
  isBoardColumn,
  onlyAssignedTo,
} from "@/features/orders/order-board";
import { RealtimeStatusIndicator } from "@/features/realtime/components/realtime-status";
import { usePanelWorkshop } from "@/features/workshop-panel/components/panel-shell";
import { useApiErrorMessage } from "@/hooks/use-api-error-message";
import { Link } from "@/i18n/navigation";
import type { StaffOrderSummary } from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const DRAG_ACTIVATION_DISTANCE_PX = 6;
const BOARD_DND_ID = "order-board";

type MoveOrder = (order: StaffOrderSummary, target: BoardColumn) => void;

function OrderCardContent({ order, onMove }: { order: StaffOrderSummary; onMove?: MoveOrder }) {
  const t = useTranslations();
  const targets = boardTargets(order);
  const selectId = `move-${order.id}`;

  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <Link
          href={{ pathname: "/panel/orders/[orderId]", params: { orderId: order.id } }}
          className="font-medium underline-offset-4 hover:underline"
        >
          {t("orderBoard.orderNumber", { number: order.number })}
        </Link>
        <span className="font-mono text-xs">{order.vehicle.plate_number}</span>
      </div>
      <p className="text-sm">
        {order.vehicle.make} {order.vehicle.model}
      </p>
      <p className="text-sm text-muted-foreground">
        {order.client.full_name} · {order.service.name}
      </p>
      <p className="text-xs text-muted-foreground">
        {order.mechanic?.full_name ?? t("orderBoard.unassigned")}
      </p>
      <p className="text-xs text-muted-foreground">
        {t("orderBoard.inStatusSince", { date: formatDateTime(order.status_changed_at) })}
      </p>
      {onMove && targets.length > 0 ? (
        <div>
          <label htmlFor={selectId} className="sr-only">
            {t("orderBoard.moveLabel", { number: order.number })}
          </label>
          <NativeSelect
            id={selectId}
            value=""
            onChange={(event) => {
              const target = event.target.value;
              if (isBoardColumn(target)) {
                onMove(order, target);
              }
            }}
            className="w-full"
          >
            <option value="">{t("orderBoard.movePlaceholder")}</option>
            {targets.map((target) => (
              <option key={target} value={target}>
                {t(`orderStatus.${target}`)}
              </option>
            ))}
          </NativeSelect>
        </div>
      ) : null}
    </>
  );
}

function OrderCard({ order, onMove }: { order: StaffOrderSummary; onMove: MoveOrder }) {
  const t = useTranslations("orderBoard");
  const canMove = boardTargets(order).length > 0;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: order.id,
    disabled: !canMove,
  });

  return (
    <li
      ref={setNodeRef}
      className={cn(
        "grid gap-1.5 rounded-lg border bg-card p-3 shadow-xs",
        isDragging ? "opacity-40" : "",
      )}
    >
      <div className="flex items-start gap-1">
        {canMove ? (
          <button
            type="button"
            className="-ml-1 cursor-grab touch-none rounded p-0.5 text-muted-foreground hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none active:cursor-grabbing"
            {...attributes}
            {...listeners}
            aria-label={t("dragHandle", { number: order.number })}
          >
            <GripVerticalIcon aria-hidden="true" className="size-4" />
          </button>
        ) : null}
        <div className="grid flex-1 gap-1.5">
          <OrderCardContent order={order} onMove={onMove} />
        </div>
      </div>
    </li>
  );
}

function BoardColumnView({
  column,
  orders,
  activeOrder,
  onMove,
}: {
  column: BoardColumn;
  orders: StaffOrderSummary[];
  activeOrder: StaffOrderSummary | undefined;
  onMove: MoveOrder;
}) {
  const t = useTranslations();
  const { setNodeRef, isOver } = useDroppable({ id: column });
  const accepts = activeOrder ? canDropOn(activeOrder, column) : false;
  const isSource = activeOrder?.status === column;
  const headingId = `column-${column}`;

  return (
    <section
      ref={setNodeRef}
      aria-labelledby={headingId}
      className={cn(
        "flex w-64 shrink-0 flex-col gap-2 rounded-lg border bg-muted/40 p-2 transition-opacity",
        activeOrder && !accepts && !isSource ? "opacity-40" : "",
        accepts ? "border-dashed border-primary/60" : "",
        isOver && accepts ? "bg-primary/10 ring-2 ring-primary" : "",
      )}
    >
      <h3
        id={headingId}
        className="flex items-center justify-between gap-2 px-1 text-sm font-medium"
      >
        <OrderStatusBadge status={column} />
        <span className="text-xs text-muted-foreground">
          {t("orderBoard.count", { count: orders.length })}
        </span>
      </h3>
      {orders.length === 0 ? (
        <p className="px-1 py-4 text-center text-xs text-muted-foreground">
          {t("orderBoard.columnEmpty")}
        </p>
      ) : (
        <ul className="grid gap-2">
          {orders.map((order) => (
            <OrderCard key={order.id} order={order} onMove={onMove} />
          ))}
        </ul>
      )}
    </section>
  );
}

function useAnnouncements(orders: readonly StaffOrderSummary[]): Announcements {
  const t = useTranslations();
  const numberOf = (id: string | number) =>
    orders.find((order) => order.id === String(id))?.number ?? "";
  const columnName = (id: string | number) =>
    isBoardColumn(String(id)) ? t(`orderStatus.${String(id) as BoardColumn}`) : String(id);
  const accepts = (activeId: string | number, overId: string | number) => {
    const order = orders.find((item) => item.id === String(activeId));
    return order ? canDropOn(order, String(overId)) : false;
  };

  return {
    onDragStart: ({ active }) => t("orderBoard.dnd.picked", { number: numberOf(active.id) }),
    onDragOver: ({ active, over }) =>
      over
        ? t("orderBoard.dnd.over", { number: numberOf(active.id), column: columnName(over.id) })
        : t("orderBoard.dnd.notOver", { number: numberOf(active.id) }),
    onDragEnd: ({ active, over }) => {
      if (!over) {
        return t("orderBoard.dnd.cancelled", { number: numberOf(active.id) });
      }
      const key = accepts(active.id, over.id) ? "dropped" : "notAllowed";
      return t(`orderBoard.dnd.${key}`, {
        number: numberOf(active.id),
        column: columnName(over.id),
      });
    },
    onDragCancel: ({ active }) => t("orderBoard.dnd.cancelled", { number: numberOf(active.id) }),
  };
}

export function OrderBoardSection() {
  const t = useTranslations();
  const errorMessage = useApiErrorMessage();
  const { workshop } = usePanelWorkshop();
  const { data: user } = useCurrentUser();
  const board = useOrderBoard(workshop.id);
  const changeStatus = useChangeOrderStatus(workshop.id);
  const [onlyMine, setOnlyMine] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: DRAG_ACTIVATION_DISTANCE_PX } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: columnKeyboardCoordinates,
      scrollBehavior: "instant",
    }),
  );

  const orders = board.data?.items ?? [];
  const visibleOrders = onlyMine && user ? onlyAssignedTo(orders, user.id) : orders;
  const columns = groupOrdersByColumn(visibleOrders);
  const cancelled = cancelledOrders(visibleOrders);
  const activeOrder = orders.find((order) => order.id === activeId);
  const announcements = useAnnouncements(orders);

  const move: MoveOrder = (order, target) => {
    changeStatus.mutate({
      orderId: order.id,
      change: { status: target, expected_status: order.status },
    });
  };

  const handleDragStart = ({ active }: DragStartEvent) => setActiveId(String(active.id));
  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    setActiveId(null);
    const order = orders.find((item) => item.id === String(active.id));
    const target = over ? String(over.id) : null;
    if (order && target && isBoardColumn(target) && canDropOn(order, target)) {
      move(order, target);
    }
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h2 className="text-lg font-semibold">{t("orderBoard.title")}</h2>
          <p className="text-sm text-muted-foreground">{t("orderBoard.hint")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <RealtimeStatusIndicator />
          <Button
            variant={onlyMine ? "secondary" : "outline"}
            size="sm"
            aria-pressed={onlyMine}
            onClick={() => setOnlyMine((value) => !value)}
          >
            {t("orderBoard.onlyMine")}
          </Button>
        </div>
      </div>

      {board.isError ? <StatusMessage tone="error" message={errorMessage(board.error)} /> : null}
      {changeStatus.isError ? (
        <StatusMessage tone="error" message={errorMessage(changeStatus.error)} />
      ) : null}
      {board.isPending ? <LoadingState label={t("common.loading")} /> : null}
      {board.data && orders.length === 0 ? (
        <EmptyState
          icon={ClipboardListIcon}
          title={t("orderBoard.empty")}
          action={
            <Link href="/panel/calendar" className={buttonVariants({ variant: "outline" })}>
              {t("orderBoard.goToCalendar")}
            </Link>
          }
        />
      ) : null}

      {board.data && orders.length > 0 ? (
        <DndContext
          id={BOARD_DND_ID}
          sensors={sensors}
          accessibility={{
            announcements,
            screenReaderInstructions: { draggable: t("orderBoard.dnd.instructions") },
          }}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setActiveId(null)}
        >
          <div
            role="group"
            aria-label={t("orderBoard.boardLabel")}
            className="relative flex gap-3 overflow-x-auto pb-2"
          >
            {BOARD_COLUMNS.map((column) => (
              <BoardColumnView
                key={column}
                column={column}
                orders={columns[column]}
                activeOrder={activeOrder}
                onMove={move}
              />
            ))}
          </div>
          <DragOverlay>
            {activeOrder ? (
              <div className="grid w-60 gap-1.5 rounded-lg border bg-card p-3 shadow-lg">
                <OrderCardContent order={activeOrder} />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      ) : null}

      {cancelled.length > 0 ? (
        <details className="rounded-lg border p-3 text-sm">
          <summary className="cursor-pointer font-medium">
            {t("orderBoard.cancelledList", { count: cancelled.length })}
          </summary>
          <ul className="mt-2 grid gap-1">
            {cancelled.map((order) => (
              <li key={order.id}>
                <Link
                  href={{ pathname: "/panel/orders/[orderId]", params: { orderId: order.id } }}
                  className="underline-offset-4 hover:underline"
                >
                  {t("orderBoard.orderNumber", { number: order.number })} ·{" "}
                  {order.vehicle.plate_number} · {order.client.full_name}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
