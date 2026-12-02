import { afterEach, describe, expect, it, vi } from "vitest";

const captureException = vi.fn();

vi.mock("@sentry/nextjs", () => ({ captureException }));

async function loadMonitoring() {
  vi.resetModules();
  return import("@/lib/monitoring");
}

describe("monitoring", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    captureException.mockClear();
  });

  it("stays silent without a DSN", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
    const monitoring = await loadMonitoring();

    await monitoring.reportError(new Error("Broken page"));

    expect(monitoring.isMonitoringEnabled()).toBe(false);
    expect(captureException).not.toHaveBeenCalled();
  });

  it("reports errors with the release and without personal data when a DSN is set", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://public@sentry.example.com/1");
    vi.stubEnv("NEXT_PUBLIC_APP_RELEASE", "8c41e2f");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_ENVIRONMENT", "staging");
    const monitoring = await loadMonitoring();
    const error = new Error("Broken page");

    await monitoring.reportError(error);

    expect(captureException).toHaveBeenCalledWith(error);
    expect(monitoring.monitoringOptions()).toMatchObject({
      release: "8c41e2f",
      environment: "staging",
      sendDefaultPii: false,
    });
  });
});
