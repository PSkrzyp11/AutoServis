import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ClientInvoiceSection } from "@/features/invoices/components/client-invoice-section";
import { buildInvoice, buildStaffOrder } from "@/features/invoices/invoice-test-data";
import type { ClientOrderDetail } from "@/lib/api/types";
import { jsonResponse, renderWithProviders } from "@/test/render-with-providers";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, className }: { children: ReactNode; className?: string }) => (
    <a href="#" className={className}>
      {children}
    </a>
  ),
}));

const ORDER = { ...buildStaffOrder(), id: "order-1" } as unknown as ClientOrderDetail;
const fetchMock = vi.fn<typeof fetch>();

describe("ClientInvoiceSection", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("shows the amount, how to pay and the items", async () => {
    fetchMock.mockImplementation(async (input) => {
      const request = input instanceof Request ? input : new Request(String(input));
      return new URL(request.url).pathname.endsWith("/invoice/pdf")
        ? jsonResponse(
            {
              error: {
                code: "INVOICE_PDF_NOT_READY",
                message: "The PDF document is being prepared",
                details: {},
              },
            },
            409,
          )
        : jsonResponse(buildInvoice(), 200);
    });
    const user = userEvent.setup();
    renderWithProviders(<ClientInvoiceSection order={ORDER} />);

    expect(screen.getByText("Faktura FV/2026/11/0001")).toBeInTheDocument();
    expect(screen.getByText(/Zapłacisz przy odbiorze auta w warsztacie/)).toBeInTheDocument();
    await user.click(await screen.findByText("Pokaż pozycje faktury"));
    expect(screen.getByText("Wymiana oleju i filtrów")).toBeInTheDocument();
    expect(screen.getByText("1 usł.")).toBeInTheDocument();
    expect(screen.getByText("NIP: 6772354913")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Pobierz PDF faktury FV/2026/11/0001" }));

    expect(
      await screen.findByText("Przygotowujemy plik PDF faktury. Spróbuj ponownie za chwilę."),
    ).toBeInTheDocument();
  });

  it("renders nothing before the invoice is issued", () => {
    const { container } = renderWithProviders(
      <ClientInvoiceSection order={{ ...ORDER, invoice: null }} />,
    );

    expect(container).toBeEmptyDOMElement();
  });
});
