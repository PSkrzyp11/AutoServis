import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ServiceBookContent } from "@/features/service-book/components/service-book-view";
import { OWN_RECORD, SERVICE_BOOK } from "@/features/service-book/service-book-test-data";
import { jsonResponse, renderWithProviders } from "@/test/render-with-providers";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, className }: { children: ReactNode; className?: string }) => (
    <a href="#" className={className}>
      {children}
    </a>
  ),
}));

const NO_CONTENT_STATUS = 204;
const fetchMock = vi.fn<typeof fetch>();

type RecordedRequest = { method: string; path: string; body: unknown };

function recordRequests(): RecordedRequest[] {
  const requests: RecordedRequest[] = [];
  fetchMock.mockImplementation(async (input) => {
    const request = input instanceof Request ? input : new Request(String(input));
    const text = await request.text();
    const path = new URL(request.url).pathname;
    requests.push({ method: request.method, path, body: text ? JSON.parse(text) : null });
    if (request.method === "DELETE") {
      return new Response(null, { status: NO_CONTENT_STATUS });
    }
    if (request.method === "POST") {
      return jsonResponse(OWN_RECORD, 201);
    }
    if (request.method === "PUT") {
      return jsonResponse({ ...SERVICE_BOOK, reminders_enabled: false }, 200);
    }
    return jsonResponse(SERVICE_BOOK, 200);
  });
  return requests;
}

describe("ServiceBookContent", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("shows the plan with items needing attention first and the merged history", async () => {
    recordRequests();
    const user = userEvent.setup();
    renderWithProviders(<ServiceBookContent book={SERVICE_BOOK} />);

    expect(screen.getByText("2 czynności wymagają uwagi.")).toBeInTheDocument();
    const plan = screen.getByRole("list", { name: "Plan obsługi auta" });
    const titles = within(plan)
      .getAllByRole("heading", { level: 3 })
      .map((heading) => heading.textContent);
    expect(titles).toEqual(["Wymiana oleju", "Przegląd techniczny", "Wymiana rozrządu"]);
    expect(within(plan).getByText("Po terminie")).toBeInTheDocument();
    expect(within(plan).getByText("Termin: 26.10.2026 lub 86 800 km")).toBeInTheDocument();

    const history = screen.getByRole("list", { name: "Historia serwisowa auta" });
    expect(within(history).getByText("Auto Serwis Mokotów · zlecenie nr 7")).toBeInTheDocument();
    expect(within(history).getByText("Wpis własny · Toyota Serwis Wola")).toBeInTheDocument();
    expect(within(history).getByText("Liczy się jako: wymiana oleju")).toBeInTheDocument();
    await user.click(within(history).getByText(/Faktura FV\/2026\/11\/0003/));
    expect(within(history).getByText("Klocki hamulcowe przód – 1 kpl.")).toBeInTheDocument();
  });

  it("validates and sends a new own entry", async () => {
    const requests = recordRequests();
    const user = userEvent.setup();
    renderWithProviders(<ServiceBookContent book={SERVICE_BOOK} />);

    await user.click(screen.getByRole("button", { name: "Dodaj wpis" }));
    await user.click(screen.getByRole("button", { name: "Dodaj wpis" }));
    expect(await screen.findByText("Tekst musi mieć co najmniej 2 znaki.")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Co zostało zrobione"), "Wymiana płynu hamulcowego");
    await user.type(screen.getByLabelText("Przebieg w km (opcjonalnie)"), "88 000");
    await user.selectOptions(screen.getByLabelText("Rodzaj obsługi"), "BRAKE_FLUID");
    await user.click(screen.getByRole("button", { name: "Dodaj wpis" }));

    expect(await screen.findByText("Wpis został dodany.")).toBeInTheDocument();
    const created = requests.find((request) => request.method === "POST");
    expect(created?.path).toBe("/api/v1/vehicles/vehicle-1/service-book/entries");
    expect(created?.body).toMatchObject({
      mileage_km: 88000,
      maintenance_kind: "BRAKE_FLUID",
      description: "Wymiana płynu hamulcowego",
      workshop_name: null,
    });
  });

  it("removes an own entry after confirmation and switches reminders off", async () => {
    const requests = recordRequests();
    const user = userEvent.setup();
    renderWithProviders(<ServiceBookContent book={SERVICE_BOOK} />);

    await user.click(screen.getByRole("button", { name: "Usuń wpis" }));
    await user.click(screen.getByRole("button", { name: "Tak, usuń" }));
    expect(await screen.findByText("Wpis został usunięty.")).toBeInTheDocument();

    await user.click(
      screen.getByRole("checkbox", { name: "Przypominaj mi o terminach e-mailem i w aplikacji" }),
    );
    expect(await screen.findByText("Ustawienie przypomnień zostało zapisane.")).toBeInTheDocument();

    expect(requests.filter((request) => request.method !== "GET")).toEqual([
      {
        method: "DELETE",
        path: "/api/v1/vehicles/vehicle-1/service-book/entries/entry-1",
        body: null,
      },
      {
        method: "PUT",
        path: "/api/v1/vehicles/vehicle-1/service-book/reminders",
        body: { enabled: false },
      },
    ]);
  });
});
