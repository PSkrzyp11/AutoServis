import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { StaffInvoiceCard } from "@/features/invoices/components/staff-invoice-card";
import { buildInvoice, buildStaffOrder } from "@/features/invoices/invoice-test-data";
import { jsonResponse, renderWithProviders } from "@/test/render-with-providers";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, className }: { children: ReactNode; className?: string }) => (
    <a href="#" className={className}>
      {children}
    </a>
  ),
}));

const WORKSHOP_ID = "workshop-1";
const INVOICE_PATH = `/api/v1/workshops/${WORKSHOP_ID}/invoices/invoice-1`;

type Recorded = { method: string; path: string; body: string };
const fetchMock = vi.fn<typeof fetch>();
let recorded: Recorded[] = [];

function serve(responses: Record<string, Response | (() => Response)>) {
  fetchMock.mockImplementation(async (input) => {
    const request = input instanceof Request ? input : new Request(String(input));
    const path = new URL(request.url).pathname;
    recorded.push({ method: request.method, path, body: await request.text() });
    const response = responses[`${request.method} ${path}`];
    if (response === undefined) {
      return jsonResponse({ error: { code: "NOT_FOUND", message: "missing", details: {} } }, 404);
    }
    return typeof response === "function" ? response() : response.clone();
  });
}

describe("StaffInvoiceCard", () => {
  beforeEach(() => {
    recorded = [];
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("lets a manager record a payment", async () => {
    serve({
      [`GET ${INVOICE_PATH}`]: jsonResponse(buildInvoice(), 200),
      [`POST ${INVOICE_PATH}/payment`]: jsonResponse(
        buildInvoice({ status: "PAID", payment_method: "CARD", paid_at: "2026-11-30T15:00:00Z" }),
        200,
      ),
    });
    const user = userEvent.setup();
    renderWithProviders(
      <StaffInvoiceCard order={buildStaffOrder()} workshopId={WORKSHOP_ID} canManage />,
    );

    await user.selectOptions(await screen.findByLabelText("Sposób płatności"), "CARD");
    await user.type(screen.getByLabelText("Notatka (opcjonalnie)"), "Terminal 2");
    await user.click(screen.getByRole("button", { name: /Zapisz płatność 742,92/ }));

    await vi.waitFor(() =>
      expect(recorded.filter((item) => item.method === "POST")).toHaveLength(1),
    );
    const payment = recorded.find((item) => item.method === "POST");
    expect(JSON.parse(payment?.body ?? "")).toEqual({ method: "CARD", note: "Terminal 2" });
    expect(screen.getByText("FV/2026/11/0001")).toBeInTheDocument();
    expect(screen.getByText("Do zapłaty")).toBeInTheDocument();
  });

  it("shows mechanics who records payments and the paid state", async () => {
    serve({
      [`GET ${INVOICE_PATH}`]: jsonResponse(
        buildInvoice({
          status: "PAID",
          payment_method: "TRANSFER",
          paid_at: "2026-11-30T15:00:00Z",
          payment_recorded_by: { id: "manager-1", full_name: "Katarzyna Lewandowska" },
        }),
        200,
      ),
    });
    renderWithProviders(
      <StaffInvoiceCard
        order={buildStaffOrder({
          invoice: { ...buildStaffOrder().invoice!, status: "PAID" },
        })}
        workshopId={WORKSHOP_ID}
        canManage={false}
      />,
    );

    expect(await screen.findByText(/Opłacona 30\.11\.2026, 16:00, Przelew\./)).toBeInTheDocument();
    expect(screen.getByText("Zapisał(a): Katarzyna Lewandowska")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Zapisz płatność/ })).not.toBeInTheDocument();
  });

  it("offers managers to issue the invoice during the repair", async () => {
    serve({
      [`POST /api/v1/workshops/${WORKSHOP_ID}/orders/order-1/invoice`]: jsonResponse(
        buildInvoice(),
        201,
      ),
    });
    const user = userEvent.setup();
    renderWithProviders(
      <StaffInvoiceCard
        order={buildStaffOrder({ status: "IN_PROGRESS", invoice: null })}
        workshopId={WORKSHOP_ID}
        canManage
      />,
    );

    await user.click(screen.getByRole("button", { name: "Wystaw fakturę teraz" }));
    await user.click(screen.getByRole("button", { name: "Tak, wystaw" }));

    await vi.waitFor(() =>
      expect(recorded.map((item) => `${item.method} ${item.path}`)).toContain(
        `POST /api/v1/workshops/${WORKSHOP_ID}/orders/order-1/invoice`,
      ),
    );
  });

  it("explains automatic invoices to mechanics", () => {
    serve({});
    renderWithProviders(
      <StaffInvoiceCard
        order={buildStaffOrder({ status: "IN_PROGRESS", invoice: null })}
        workshopId={WORKSHOP_ID}
        canManage={false}
      />,
    );

    expect(
      screen.getByText("Faktura wystawi się automatycznie, gdy zlecenie będzie gotowe do odbioru."),
    ).toBeInTheDocument();
  });
});
