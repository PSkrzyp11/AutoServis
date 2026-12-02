import { isMonitoringEnabled, monitoringOptions } from "@/lib/monitoring";

if (isMonitoringEnabled()) {
  void import("@sentry/nextjs").then((Sentry) => {
    Sentry.init(monitoringOptions());
  });
}
