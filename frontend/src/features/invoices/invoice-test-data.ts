import type { StaffInvoice, StaffOrderDetail } from "@/lib/api/types";

export function buildInvoice(overrides: Partial<StaffInvoice> = {}): StaffInvoice {
  return {
    id: "invoice-1",
    number: "FV/2026/11/0001",
    status: "ISSUED",
    issue_date: "2026-11-30",
    due_date: "2026-12-07",
    sale_date: "2026-11-30",
    total_net: "604.00",
    total_vat: "138.92",
    total_gross: "742.92",
    paid_at: null,
    payment_method: null,
    pdf_ready: true,
    seller: {
      name: "Garaż pod Wawelem",
      tax_id: "6793124584",
      street: "ul. Zakopiańska 62",
      postal_code: "30-418",
      city: "Kraków",
    },
    seller_phone: "+48 12 345 67 89",
    seller_email: "biuro.wawel@example.com",
    buyer: {
      name: "Król Transport sp. z o.o.",
      tax_id: "6772354913",
      street: "ul. Wielicka 112",
      postal_code: "30-552",
      city: "Kraków",
    },
    buyer_email: "bartosz.krol@example.com",
    items: [
      {
        id: "item-1",
        position: 1,
        name: "Wymiana oleju i filtrów",
        quantity: "1.00",
        unit: "SERVICE",
        unit_price_net: "199.00",
        vat_rate: "23.00",
        net_amount: "199.00",
        vat_amount: "45.77",
        gross_amount: "244.77",
      },
    ],
    vat_summary: [
      { vat_rate: "23.00", net_amount: "604.00", vat_amount: "138.92", gross_amount: "742.92" },
    ],
    order_id: "order-1",
    issued_by: null,
    payment_recorded_by: null,
    payment_note: null,
    reminder_sent_at: null,
    ...overrides,
  };
}

export function buildStaffOrder(overrides: Partial<StaffOrderDetail> = {}): StaffOrderDetail {
  return {
    id: "order-1",
    number: 13,
    status: "READY",
    invoice: {
      id: "invoice-1",
      number: "FV/2026/11/0001",
      status: "ISSUED",
      issue_date: "2026-11-30",
      due_date: "2026-12-07",
      total_gross: "742.92",
      paid_at: null,
    },
    ...overrides,
  } as StaffOrderDetail;
}
