import type {
  MaintenanceKind,
  MaintenanceState,
  MaintenanceStatus,
  OwnEntryRecord,
  ServiceBook,
  WorkshopOrderRecord,
} from "@/lib/api/types";

export function planItem(
  kind: MaintenanceKind,
  state: MaintenanceState,
  overrides: Partial<MaintenanceStatus> = {},
): MaintenanceStatus {
  return {
    kind,
    state,
    interval_months: 12,
    interval_km: null,
    last_performed_on: null,
    last_mileage_km: null,
    due_on: null,
    due_mileage_km: null,
    ...overrides,
  };
}

export const WORKSHOP_RECORD: WorkshopOrderRecord = {
  source: "WORKSHOP_ORDER",
  order_id: "order-1",
  order_number: 7,
  completed_on: "2026-11-23",
  workshop_name: "Auto Serwis Mokotów",
  service_name: "Wymiana klocków hamulcowych (jedna oś)",
  maintenance_kind: null,
  intake_mileage_km: 87400,
  diagnosis: "Klocki przednie zużyte do 2 mm.",
  invoice: {
    id: "invoice-1",
    number: "FV/2026/11/0003",
    status: "PAID",
    total_gross: "541.20",
    items: [
      { name: "Wymiana klocków hamulcowych (jedna oś)", quantity: "1.00", unit: "SERVICE" },
      { name: "Klocki hamulcowe przód", quantity: "1.00", unit: "SET" },
    ],
  },
};

export const OWN_RECORD: OwnEntryRecord = {
  source: "OWN_ENTRY",
  id: "entry-1",
  performed_on: "2025-10-26",
  mileage_km: 71800,
  maintenance_kind: "OIL_CHANGE",
  description: "Wymiana oleju 0W-20 i filtra oleju",
  workshop_name: "Toyota Serwis Wola",
  created_at: "2026-11-30T10:00:00Z",
};

export const SERVICE_BOOK: ServiceBook = {
  vehicle: {
    id: "vehicle-1",
    make: "Toyota",
    model: "Corolla",
    production_year: 2019,
    plate_number: "WA58213",
    vin: "SB1K93BE10E412873",
    mileage_km: 87400,
    engine: "1.8 Hybrid",
    created_at: "2026-11-01T10:00:00Z",
  },
  reminders_enabled: true,
  plan: [
    planItem("OIL_CHANGE", "OVERDUE", {
      interval_km: 15000,
      last_performed_on: "2025-10-26",
      last_mileage_km: 71800,
      due_on: "2026-10-26",
      due_mileage_km: 86800,
    }),
    planItem("TECHNICAL_INSPECTION", "DUE_SOON", {
      last_performed_on: "2025-12-15",
      due_on: "2026-12-15",
    }),
    planItem("TIMING_BELT", "UNKNOWN", { interval_months: 60, interval_km: 120000 }),
  ],
  history: [WORKSHOP_RECORD, OWN_RECORD],
};
