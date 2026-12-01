import type { WorkshopDashboard } from "@/lib/api/types";

export const DASHBOARD: WorkshopDashboard = {
  period: { from_date: "2026-11-02", to_date: "2026-12-01" },
  previous_period: { from_date: "2026-10-03", to_date: "2026-11-01" },
  current: {
    revenue: { invoiced_gross: "12400.00", invoice_count: 14, paid_gross: "9900.00" },
    orders: {
      opened: 18,
      completed: 15,
      cancelled: 2,
      average_repair_hours: 18.5,
      median_repair_hours: 12,
    },
    estimates: { accepted: 9, rejected: 1, acceptance_rate: 0.9 },
    appointments: { finished: 20, no_show: 1, no_show_rate: 0.05 },
  },
  previous: {
    revenue: { invoiced_gross: "10000.00", invoice_count: 11, paid_gross: "0.00" },
    orders: {
      opened: 14,
      completed: 12,
      cancelled: 1,
      average_repair_hours: 20,
      median_repair_hours: 15,
    },
    estimates: { accepted: 8, rejected: 2, acceptance_rate: 0.8 },
    appointments: { finished: 16, no_show: 2, no_show_rate: 0.125 },
  },
  granularity: "DAY",
  revenue_series: [
    { period_start: "2026-11-30", invoiced_gross: "1230.00", paid_gross: "0.00" },
    { period_start: "2026-12-01", invoiced_gross: "369.00", paid_gross: "1230.00" },
  ],
  top_services: [
    {
      service_type_id: "service-1",
      name: "Wymiana oleju i filtrów",
      completed_orders: 6,
      invoiced_gross: "3540.00",
    },
    {
      service_type_id: "service-2",
      name: "Przegląd okresowy",
      completed_orders: 3,
      invoiced_gross: "2100.00",
    },
  ],
  mechanics: [
    {
      mechanic_id: "mechanic-1",
      full_name: "Marek Kamiński",
      open_orders: 2,
      completed_orders: 7,
    },
  ],
  snapshot: {
    open_orders_by_status: [
      { status: "RECEIVED", count: 1 },
      { status: "DIAGNOSIS", count: 0 },
      { status: "WAITING_FOR_APPROVAL", count: 1 },
      { status: "WAITING_FOR_PARTS", count: 2 },
      { status: "IN_PROGRESS", count: 1 },
      { status: "READY", count: 2 },
    ],
    unassigned_open_orders: 2,
    outstanding_gross: "369.00",
    outstanding_count: 1,
    appointments_today: 3,
    appointments_tomorrow: 4,
    low_stock_parts: 3,
  },
};
