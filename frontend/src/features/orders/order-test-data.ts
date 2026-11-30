import type { OrderStatus, StaffOrderSummary } from "@/lib/api/types";

export function buildOrder(overrides: Partial<StaffOrderSummary> = {}): StaffOrderSummary {
  const status: OrderStatus = overrides.status ?? "RECEIVED";
  return {
    id: "order-1",
    number: 1,
    status,
    status_changed_at: "2026-11-30T08:00:00Z",
    created_at: "2026-11-30T08:00:00Z",
    closed_at: null,
    has_diagnosis: false,
    vehicle: {
      id: "vehicle-1",
      make: "Toyota",
      model: "Corolla",
      production_year: 2019,
      plate_number: "WA58213",
      mileage_km: 87400,
    },
    client: {
      id: "client-1",
      full_name: "Magdalena Jankowska",
      email: "magdalena.jankowska@example.com",
      phone: null,
    },
    service: { id: "service-1", name: "Przegląd okresowy", duration_minutes: 120 },
    mechanic: null,
    appointment: {
      id: "appointment-1",
      start_at: "2026-11-30T08:00:00Z",
      end_at: "2026-11-30T10:00:00Z",
      bay_name: "Podnośnik A",
      problem_description: null,
    },
    allowed_transitions: ["DIAGNOSIS", "CANCELLED"],
    ...overrides,
  };
}
