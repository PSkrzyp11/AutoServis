import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DashboardContent } from "@/features/dashboard/components/dashboard-content";
import { DASHBOARD } from "@/features/dashboard/dashboard-test-data";
import { formatCurrency, formatSignedPercent } from "@/lib/format";
import { jsonResponse, renderWithProviders } from "@/test/render-with-providers";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, className }: { children: ReactNode; className?: string }) => (
    <a href="#" className={className}>
      {children}
    </a>
  ),
}));

const TODAY = "2026-12-01";
const PERIOD = { from: "2026-11-02", to: TODAY };
const fetchMock = vi.fn<typeof fetch>();
const WHITESPACE = /\s/g;

function visibleText(value: string): string {
  return value.replace(WHITESPACE, " ");
}

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function renderDashboard(onPeriodChange = vi.fn()) {
  renderWithProviders(
    <DashboardContent
      workshopId="workshop-1"
      period={PERIOD}
      today={TODAY}
      onPeriodChange={onPeriodChange}
    />,
  );
  return onPeriodChange;
}

describe("DashboardContent", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("ResizeObserver", NoopResizeObserver);
    fetchMock.mockImplementation(async () => jsonResponse(DASHBOARD, 200));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("shows the workshop right now and the figures of the period", async () => {
    renderDashboard();

    expect(await screen.findByText("Teraz w warsztacie")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Wizyty dziś\s*3/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Nieopłacone faktury\s*1/ })).toBeInTheDocument();
    const openOrders = screen.getByRole("list", { name: "Otwarte zlecenia według statusu" });
    expect(within(openOrders).getByText("Czeka na części")).toBeInTheDocument();
    expect(screen.getByText("Razem otwartych: 7")).toBeInTheDocument();

    const kpis = screen.getByRole("list", { name: "Najważniejsze wyniki" });
    expect(within(kpis).getByText(visibleText(formatCurrency(12400)))).toBeInTheDocument();
    expect(within(kpis).getByText(visibleText(formatSignedPercent(0.24)))).toBeInTheDocument();
    expect(within(kpis).getByText("14 faktur")).toBeInTheDocument();
    expect(within(kpis).getByText("brak danych do porównania")).toBeInTheDocument();
    expect(within(kpis).getByText("+10 p.p.")).toBeInTheDocument();
    expect(within(kpis).getByText("18,5 godz.")).toBeInTheDocument();
    expect(within(kpis).getByText("1 z 20 wizyt")).toBeInTheDocument();

    const services = screen.getByRole("list", { name: "Najczęstsze usługi" });
    expect(within(services).getByText("6 zleceń")).toBeInTheDocument();
    expect(
      within(services).getByText(visibleText(`faktury: ${formatCurrency(3540)}`)),
    ).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Marek Kamiński" })).toBeInTheDocument();
  });

  it("offers the chart data as a table", async () => {
    const user = userEvent.setup();
    renderDashboard();

    await user.click(await screen.findByText("Pokaż dane jako tabelę"));

    const rows = screen.getAllByRole("row").filter((row) => within(row).queryByText("30.11.2026"));
    expect(rows).toHaveLength(1);
    expect(
      within(rows[0] as HTMLElement).getByText(visibleText(formatCurrency(1230))),
    ).toBeInTheDocument();
  });

  it("switches presets and validates a custom range", async () => {
    const user = userEvent.setup();
    const onPeriodChange = renderDashboard();

    await user.click(await screen.findByRole("button", { name: "7 dni" }));
    expect(onPeriodChange).toHaveBeenLastCalledWith({ from: "2026-11-25", to: TODAY });

    await user.click(screen.getByRole("button", { name: "Własny zakres" }));
    const from = screen.getByLabelText("Od");
    const to = screen.getByLabelText("Do");
    await user.clear(from);
    await user.type(from, "2026-11-20");
    await user.clear(to);
    await user.type(to, "2026-11-10");
    await user.click(screen.getByRole("button", { name: "Pokaż" }));
    expect(
      screen.getByText("Data końcowa nie może być wcześniejsza niż początkowa."),
    ).toBeInTheDocument();

    await user.clear(to);
    await user.type(to, "2026-11-30");
    await user.click(screen.getByRole("button", { name: "Pokaż" }));
    expect(onPeriodChange).toHaveBeenLastCalledWith({ from: "2026-11-20", to: "2026-11-30" });
  });
});
