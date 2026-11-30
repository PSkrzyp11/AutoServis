import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ClientEstimateSection } from "@/features/estimates/components/client-estimate-section";
import type { ClientOrderDetail, Estimate } from "@/lib/api/types";
import { jsonResponse, renderWithProviders } from "@/test/render-with-providers";

const ORDER_ID = "order-1";
const ESTIMATE_ID = "estimate-1";
const ESTIMATES_PATH = `/api/v1/orders/${ORDER_ID}/estimates`;

const ORDER = {
  id: ORDER_ID,
  number: 12,
  status: "WAITING_FOR_APPROVAL",
} as ClientOrderDetail;

const SENT_ESTIMATE: Estimate = {
  id: ESTIMATE_ID,
  version: 1,
  status: "SENT",
  labor_net: "225.00",
  parts_net: "379.80",
  total_net: "604.80",
  total_vat: "139.10",
  total_gross: "743.90",
  created_at: "2026-11-30T09:00:00Z",
  sent_at: "2026-11-30T10:00:00Z",
  decided_at: null,
  decided_on_behalf: false,
  decision_note: null,
  items: [
    {
      id: "item-1",
      position: 1,
      type: "PART",
      part_id: "part-1",
      name: "Cewka zapłonowa",
      quantity: "2.00",
      unit: "PIECE",
      unit_price_net: "189.90",
      vat_rate: "23.00",
      net_amount: "379.80",
      vat_amount: "87.35",
      gross_amount: "467.15",
    },
    {
      id: "item-2",
      position: 2,
      type: "LABOR",
      part_id: null,
      name: "Wymiana cewek",
      quantity: "1.50",
      unit: "HOUR",
      unit_price_net: "150.00",
      vat_rate: "23.00",
      net_amount: "225.00",
      vat_amount: "51.75",
      gross_amount: "276.75",
    },
  ],
};

const fetchMock = vi.fn<typeof fetch>();

type RecordedRequest = { method: string; path: string; body: string };
let requests: RecordedRequest[] = [];

function serveEstimates(decided: Estimate) {
  let current = SENT_ESTIMATE;
  fetchMock.mockImplementation(async (input) => {
    const request = input instanceof Request ? input : new Request(input);
    const path = new URL(request.url).pathname;
    requests.push({ method: request.method, path, body: await request.text() });
    if (request.method === "POST") {
      current = decided;
      return jsonResponse(decided, 200);
    }
    return jsonResponse([current], 200);
  });
}

describe("ClientEstimateSection", () => {
  beforeEach(() => {
    requests = [];
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("shows the items and accepts the estimate after confirmation", async () => {
    serveEstimates({ ...SENT_ESTIMATE, status: "ACCEPTED", decided_at: "2026-11-30T11:00:00Z" });
    const user = userEvent.setup();
    renderWithProviders(<ClientEstimateSection order={ORDER} />);

    const table = await screen.findByRole("table", { name: "Kosztorys, wersja 1" });
    expect(within(table).getByText("Cewka zapłonowa")).toBeInTheDocument();
    expect(within(table).getByText("1,5 godz.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Akceptuję/ }));
    expect(screen.getByText(/Zlecić naprawę za 743,90/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Tak, akceptuję" }));

    await vi.waitFor(() =>
      expect(requests).toContainEqual({
        method: "POST",
        path: `${ESTIMATES_PATH}/${ESTIMATE_ID}/accept`,
        body: "",
      }),
    );
    expect(await screen.findByText("Historia kosztorysów")).toBeInTheDocument();
    expect(screen.getByText("Zaakceptowany")).toBeInTheDocument();
  });

  it("sends the optional rejection reason", async () => {
    serveEstimates({ ...SENT_ESTIMATE, status: "REJECTED", decided_at: "2026-11-30T11:00:00Z" });
    const user = userEvent.setup();
    renderWithProviders(<ClientEstimateSection order={ORDER} />);

    await user.click(await screen.findByRole("button", { name: "Odrzuć" }));
    await user.type(screen.getByLabelText("Powód odrzucenia (opcjonalnie)"), "Za drogo");
    await user.click(screen.getByRole("button", { name: "Odrzuć kosztorys" }));

    await vi.waitFor(() =>
      expect(requests).toContainEqual({
        method: "POST",
        path: `${ESTIMATES_PATH}/${ESTIMATE_ID}/reject`,
        body: JSON.stringify({ reason: "Za drogo" }),
      }),
    );
  });

  it("explains when there is no estimate yet", async () => {
    fetchMock.mockResolvedValue(jsonResponse([], 200));
    renderWithProviders(<ClientEstimateSection order={{ ...ORDER, status: "DIAGNOSIS" }} />);

    expect(
      await screen.findByText("Kosztorys pojawi się tutaj, gdy warsztat go przygotuje."),
    ).toBeInTheDocument();
  });
});
