"use client";

import { useTranslations } from "next-intl";

import { type RealtimeStatus, useRealtimeStore } from "@/features/realtime/realtime-store";
import { cn } from "@/lib/utils";

const DOT_CLASS_NAMES: Record<Exclude<RealtimeStatus, "idle">, string> = {
  connecting: "bg-amber-500",
  open: "bg-emerald-500",
  reconnecting: "bg-amber-500",
  unavailable: "bg-destructive",
};

export function RealtimeStatusIndicator() {
  const t = useTranslations("realtime");
  const status = useRealtimeStore((state) => state.status);

  return (
    <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
      {status === "idle" ? null : (
        <>
          <span aria-hidden="true" className={cn("size-2 rounded-full", DOT_CLASS_NAMES[status])} />
          {t(status)}
        </>
      )}
    </p>
  );
}
