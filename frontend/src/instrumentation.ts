import type { Instrumentation } from "next";

import { isMonitoringEnabled, monitoringOptions } from "@/lib/monitoring";

const NODE_RUNTIME = "nodejs";

function shouldMonitorServer(): boolean {
  return isMonitoringEnabled() && process.env.NEXT_RUNTIME === NODE_RUNTIME;
}

export async function register(): Promise<void> {
  if (!shouldMonitorServer()) {
    return;
  }
  const Sentry = await import("@sentry/nextjs");
  Sentry.init(monitoringOptions());
}

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (!shouldMonitorServer()) {
    return;
  }
  const Sentry = await import("@sentry/nextjs");
  Sentry.captureRequestError(error, request, context);
};
