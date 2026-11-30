import type { ClientRect, KeyboardCoordinateGetter } from "@dnd-kit/core";
import type { Coordinates } from "@dnd-kit/utilities";

const NEXT_COLUMN_KEY = "ArrowRight";
const PREVIOUS_COLUMN_KEY = "ArrowLeft";
const COLUMN_INSET_PX = 8;
const COLUMN_HEADER_OFFSET_PX = 40;

export type ColumnDirection = "next" | "previous";

export function neighbourColumnPosition(
  columns: readonly ClientRect[],
  dragged: ClientRect,
  direction: ColumnDirection,
): Coordinates | null {
  const center = dragged.left + dragged.width / 2;
  const ordered = [...columns].sort((first, second) => first.left - second.left);
  const target =
    direction === "next"
      ? ordered.find((column) => column.left > center)
      : ordered.findLast((column) => column.left + column.width < center);
  if (target === undefined) {
    return null;
  }
  return { x: target.left + COLUMN_INSET_PX, y: target.top + COLUMN_HEADER_OFFSET_PX };
}

export const columnKeyboardCoordinates: KeyboardCoordinateGetter = (
  event,
  { currentCoordinates, context },
) => {
  const direction: ColumnDirection | null =
    event.code === NEXT_COLUMN_KEY
      ? "next"
      : event.code === PREVIOUS_COLUMN_KEY
        ? "previous"
        : null;
  if (direction === null || context.collisionRect === null) {
    return undefined;
  }
  event.preventDefault();
  const columns = [...context.droppableRects.values()];
  return neighbourColumnPosition(columns, context.collisionRect, direction) ?? currentCoordinates;
};
