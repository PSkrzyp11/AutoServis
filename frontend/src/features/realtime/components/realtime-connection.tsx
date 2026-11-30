"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { useCurrentUser } from "@/features/auth/api";
import {
  defaultRealtimeBase,
  parseRealtimeEvent,
  queryKeysForEvent,
  realtimeSocketUrl,
  reconnectDelay,
  shouldReconnect,
} from "@/features/realtime/realtime-events";
import { useRealtimeStore } from "@/features/realtime/realtime-store";
import { callApi } from "@/lib/api/call";
import { apiClient } from "@/lib/api/client";
import type { RealtimeTicket } from "@/lib/api/types";

function requestTicket(): Promise<RealtimeTicket> {
  return callApi(() => apiClient.POST("/api/v1/realtime/tickets"));
}

function realtimeBase(): string {
  return process.env.NEXT_PUBLIC_WS_URL || defaultRealtimeBase(window.location);
}

export function RealtimeConnection() {
  const queryClient = useQueryClient();
  const setStatus = useRealtimeStore((state) => state.setStatus);
  const { data: user } = useCurrentUser();
  const userId = user?.id;

  useEffect(() => {
    if (!userId) {
      return undefined;
    }
    let socket: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let connectedBefore = false;
    let stopped = false;

    function scheduleReconnect() {
      if (stopped) {
        return;
      }
      setStatus("reconnecting");
      retryTimer = setTimeout(connect, reconnectDelay(attempt));
      attempt += 1;
    }

    function handleMessage(message: MessageEvent) {
      const event = parseRealtimeEvent(message.data);
      if (event === null) {
        return;
      }
      for (const queryKey of queryKeysForEvent(event)) {
        void queryClient.invalidateQueries({ queryKey });
      }
    }

    function handleOpen() {
      attempt = 0;
      setStatus("open");
      if (connectedBefore) {
        void queryClient.invalidateQueries();
      }
      connectedBefore = true;
    }

    function handleClose(event: CloseEvent) {
      socket = null;
      if (stopped) {
        return;
      }
      if (shouldReconnect(event.code)) {
        scheduleReconnect();
      } else {
        setStatus("unavailable");
      }
    }

    function connect() {
      setStatus(connectedBefore || attempt > 0 ? "reconnecting" : "connecting");
      requestTicket().then(
        (issued) => {
          if (stopped) {
            return;
          }
          socket = new WebSocket(realtimeSocketUrl(realtimeBase(), issued.ticket));
          socket.addEventListener("open", handleOpen);
          socket.addEventListener("message", handleMessage);
          socket.addEventListener("close", handleClose);
        },
        () => scheduleReconnect(),
      );
    }

    connect();
    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      socket?.close();
      setStatus("idle");
    };
  }, [userId, queryClient, setStatus]);

  return null;
}
