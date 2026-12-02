const SENTRY_DSN = process.env.NEXT_PUBLIC_SENTRY_DSN;
const SENTRY_ENVIRONMENT = process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || process.env.NODE_ENV;
const APP_RELEASE = process.env.NEXT_PUBLIC_APP_RELEASE || undefined;
const TRACES_SAMPLE_RATE = 0.1;

export type MonitoringOptions = {
  dsn: string | undefined;
  environment: string;
  release: string | undefined;
  tracesSampleRate: number;
  sendDefaultPii: boolean;
};

export function isMonitoringEnabled(): boolean {
  return Boolean(SENTRY_DSN);
}

export function monitoringOptions(): MonitoringOptions {
  return {
    dsn: SENTRY_DSN,
    environment: SENTRY_ENVIRONMENT,
    release: APP_RELEASE,
    tracesSampleRate: TRACES_SAMPLE_RATE,
    sendDefaultPii: false,
  };
}

export async function reportError(error: unknown): Promise<void> {
  if (!isMonitoringEnabled()) {
    return;
  }
  const Sentry = await import("@sentry/nextjs");
  Sentry.captureException(error);
}
