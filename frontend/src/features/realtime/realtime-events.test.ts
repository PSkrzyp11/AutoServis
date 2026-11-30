import { describe, expect, it } from "vitest";

import {
  defaultRealtimeBase,
  parseRealtimeEvent,
  queryKeysForEvent,
  realtimeSocketUrl,
  reconnectDelay,
  RECONNECT_MAX_DELAY_MS,
  shouldReconnect,
} from "@/features/realtime/realtime-events";

const ORDER_EVENT = JSON.stringify({
  type: "order.changed",
  entity_id: "order-1",
  workshop_id: "workshop-1",
});

describe("parseRealtimeEvent", () => {
  it("accepts known events", () => {
    expect(parseRealtimeEvent(ORDER_EVENT)).toEqual({
      type: "order.changed",
      entity_id: "order-1",
      workshop_id: "workshop-1",
    });
  });

  it.each([
    ["broken json", "{"],
    ["unknown type", JSON.stringify({ type: "invoice.paid", entity_id: "x" })],
    ["missing id", JSON.stringify({ type: "order.changed" })],
    ["binary frame", new ArrayBuffer(4)],
  ])("ignores %s", (_label, data) => {
    expect(parseRealtimeEvent(data)).toBeNull();
  });
});

describe("queryKeysForEvent", () => {
  it("refreshes orders and stock after an order change", () => {
    expect(queryKeysForEvent({ type: "order.changed", entity_id: "order-1" })).toEqual([
      ["orders"],
      ["parts"],
    ]);
  });

  it("refreshes the calendar of the workshop and the client appointments", () => {
    expect(
      queryKeysForEvent({
        type: "appointment.changed",
        entity_id: "appointment-1",
        workshop_id: "workshop-1",
      }),
    ).toEqual([["workshop", "workshop-1", "appointments"], ["my-appointments"]]);
  });

  it("refreshes notifications and related client data after a notification", () => {
    expect(queryKeysForEvent({ type: "notification.created", entity_id: "n-1" })).toEqual([
      ["notifications"],
      ["orders"],
      ["parts"],
      ["my-appointments"],
    ]);
  });

  it("refreshes the conversation after a chat change", () => {
    expect(
      queryKeysForEvent({ type: "chat.changed", entity_id: "order-1", workshop_id: "workshop-1" }),
    ).toEqual([["chat"]]);
  });
});

describe("connection helpers", () => {
  it("backs off exponentially up to a limit", () => {
    expect([0, 1, 2, 3].map(reconnectDelay)).toEqual([1_000, 2_000, 4_000, 8_000]);
    expect(reconnectDelay(20)).toBe(RECONNECT_MAX_DELAY_MS);
  });

  it("stops reconnecting when the origin is rejected", () => {
    expect(shouldReconnect(4403)).toBe(false);
    expect(shouldReconnect(4401)).toBe(true);
    expect(shouldReconnect(1006)).toBe(true);
  });

  it("builds socket urls", () => {
    expect(defaultRealtimeBase({ protocol: "https:", host: "autoservis.pl" })).toBe(
      "wss://autoservis.pl",
    );
    expect(defaultRealtimeBase({ protocol: "http:", host: "localhost:3000" })).toBe(
      "ws://localhost:3000",
    );
    expect(realtimeSocketUrl("ws://localhost:8000", "a+b/c")).toBe(
      "ws://localhost:8000/api/v1/realtime/socket?ticket=a%2Bb%2Fc",
    );
  });
});
