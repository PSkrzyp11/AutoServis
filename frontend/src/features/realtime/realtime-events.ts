import type { QueryKey } from "@tanstack/react-query";
import { z } from "zod";

import { bookingKeys } from "@/features/booking/api";
import { chatKeys } from "@/features/chat/query-keys";
import { inventoryKeys } from "@/features/inventory/query-keys";
import { notificationKeys } from "@/features/notifications/query-keys";
import { orderKeys } from "@/features/orders/query-keys";
import { workshopKeys } from "@/features/workshop-panel/api";

export const REALTIME_SOCKET_PATH = "/api/v1/realtime/socket";
export const RECONNECT_BASE_DELAY_MS = 1_000;
export const RECONNECT_MAX_DELAY_MS = 30_000;
export const ORIGIN_NOT_ALLOWED_CLOSE_CODE = 4403;

const SECURE_HTTP_PROTOCOL = "https:";

const realtimeEventSchema = z.object({
  type: z.enum(["order.changed", "appointment.changed", "notification.created", "chat.changed"]),
  entity_id: z.string(),
  workshop_id: z.string().nullish(),
});

export type RealtimeEvent = z.infer<typeof realtimeEventSchema>;

export function parseRealtimeEvent(data: unknown): RealtimeEvent | null {
  if (typeof data !== "string") {
    return null;
  }
  try {
    const parsed = realtimeEventSchema.safeParse(JSON.parse(data));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function queryKeysForEvent(event: RealtimeEvent): QueryKey[] {
  switch (event.type) {
    case "order.changed":
      return [orderKeys.all, inventoryKeys.all];
    case "appointment.changed":
      return [
        event.workshop_id ? workshopKeys.appointments(event.workshop_id) : ["workshop"],
        bookingKeys.myAppointments,
      ];
    case "notification.created":
      return [notificationKeys.all, orderKeys.all, inventoryKeys.all, bookingKeys.myAppointments];
    case "chat.changed":
      return [chatKeys.all];
  }
}

export function reconnectDelay(attempt: number): number {
  return Math.min(RECONNECT_BASE_DELAY_MS * 2 ** attempt, RECONNECT_MAX_DELAY_MS);
}

export function shouldReconnect(closeCode: number): boolean {
  return closeCode !== ORIGIN_NOT_ALLOWED_CLOSE_CODE;
}

export function defaultRealtimeBase(location: Pick<Location, "protocol" | "host">): string {
  const protocol = location.protocol === SECURE_HTTP_PROTOCOL ? "wss:" : "ws:";
  return `${protocol}//${location.host}`;
}

export function realtimeSocketUrl(base: string, ticket: string): string {
  const url = new URL(REALTIME_SOCKET_PATH, base);
  url.searchParams.set("ticket", ticket);
  return url.toString();
}
