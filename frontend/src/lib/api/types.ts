import type { components } from "@/lib/api/schema";

type Schemas = components["schemas"];

export type User = Schemas["UserRead"];
export type UserRole = Schemas["UserRole"];
export type UserSortField = Schemas["UserSortField"];
export type SortOrder = Schemas["SortOrder"];
export type UserPage = Schemas["Page_UserRead_"];
export type AccessTokenResponse = Schemas["AccessTokenResponse"];
export type ErrorResponse = Schemas["ErrorResponse"];
export type BackendErrorCode = Schemas["ErrorCode"];

export type WorkshopSummary = Schemas["WorkshopSummary"];
export type WorkshopRead = Schemas["WorkshopRead"];
export type WorkshopPage = Schemas["Page_WorkshopRead_"];
export type WorkshopSummaryPage = Schemas["Page_WorkshopSummary_"];
export type WorkshopPublicDetail = Schemas["WorkshopPublicDetail"];
export type WorkshopStaffDetail = Schemas["WorkshopStaffDetail"];
export type WorkshopMember = Schemas["WorkshopMemberRead"];
export type OpeningHoursEntry = Schemas["OpeningHoursEntry"];
export type Closure = Schemas["ClosureRead"];
export type Bay = Schemas["BayRead"];
export type BayType = Schemas["BayType"];
export type ServiceType = Schemas["ServiceTypeRead"];
export type Vehicle = Schemas["VehicleRead"];
export type VehiclePage = Schemas["Page_VehicleRead_"];
export type Appointment = Schemas["AppointmentRead"];
export type StaffAppointment = Schemas["StaffAppointmentRead"];
export type AppointmentPage = Schemas["Page_AppointmentRead_"];
export type AppointmentScope = Schemas["AppointmentScope"];
export type AppointmentStatus = Schemas["AppointmentStatus"];
export type DayAvailability = Schemas["DayAvailability"];
export type AvailableSlot = Schemas["AvailableSlotRead"];
export type AppointmentOrder = Schemas["AppointmentOrder"];
export type OrderStatus = Schemas["OrderStatus"];
export type MaintenanceKind = Schemas["MaintenanceKind"];
export type MaintenanceState = Schemas["MaintenanceState"];
export type MaintenanceStatus = Schemas["MaintenanceStatusRead"];
export type ServiceBook = Schemas["ServiceBookRead"];
export type ServiceHistoryRecord = ServiceBook["history"][number];
export type WorkshopOrderRecord = Schemas["WorkshopOrderRecord"];
export type OwnEntryRecord = Schemas["OwnEntryRecord"];
export type ServiceEntryCreate = Schemas["ServiceEntryCreate"];
export type StaffVehicleHistory = Schemas["StaffVehicleHistory"];
export type WorkshopDashboard = Schemas["WorkshopDashboard"];
export type DashboardPeriodMetrics = Schemas["PeriodMetrics"];
export type RevenuePoint = Schemas["RevenuePoint"];
export type SeriesGranularity = Schemas["SeriesGranularity"];
export type OpenOrdersCount = Schemas["StatusCount"];
export type MechanicWorkload = Schemas["MechanicWorkload"];
export type TopService = Schemas["TopService"];
export type OrderScope = Schemas["OrderScope"];
export type StaffOrderSummary = Schemas["StaffOrderSummary"];
export type StaffOrderDetail = Schemas["StaffOrderDetail"];
export type OrderBoard = Schemas["OrderBoard"];
export type OrderHistoryEntry = Schemas["OrderHistoryEntry"];
export type ClientOrder = Schemas["ClientOrderRead"];
export type ClientOrderDetail = Schemas["ClientOrderDetail"];
export type ClientOrderPage = Schemas["Page_ClientOrderRead_"];
export type OrderStatusChange = Schemas["OrderStatusChange"];
export type NotificationPage = Schemas["NotificationPage"];
export type AppNotification = NotificationPage["items"][number];
export type UnreadNotificationCount = Schemas["UnreadNotificationCount"];
export type RealtimeTicket = Schemas["RealtimeTicketRead"];
export type QuantityUnit = Schemas["QuantityUnit"];
export type Part = Schemas["PartRead"];
export type PartPage = Schemas["Page_PartRead_"];
export type PartCreate = Schemas["PartCreate"];
export type PartUpdate = Schemas["PartUpdate"];
export type PartSortField = Schemas["PartSortField"];
export type StockMovement = Schemas["StockMovementRead"];
export type StockMovementPage = Schemas["Page_StockMovementRead_"];
export type StockMovementCreate = Schemas["StockMovementCreate"];
export type ManualMovementReason = Schemas["ManualMovementReason"];
export type StockMovementReason = Schemas["StockMovementReason"];
export type EstimateStatus = Schemas["EstimateStatus"];
export type EstimateItemType = Schemas["EstimateItemType"];
export type Estimate = Schemas["EstimateRead"];
export type EstimateItem = Schemas["EstimateItemRead"];
export type StaffEstimate = Schemas["StaffEstimateRead"];
export type StaffEstimateItem = Schemas["StaffEstimateItemRead"];
export type EstimateItemsUpdate = Schemas["EstimateItemsUpdate"];
export type EstimateDecisionOnBehalf = Schemas["EstimateDecisionOnBehalf"];
export type EstimateDecision = Schemas["EstimateDecision"];
export type ChatPage = Schemas["ChatPage"];
export type ChatMessage = Schemas["MessageRead"];
export type ChatAttachment = Schemas["AttachmentRead"];
export type AttachmentContentType = Schemas["AttachmentContentType"];
export type AttachmentUpload = Schemas["AttachmentUploadRead"];
export type MessageCreate = Schemas["MessageCreate"];
export type InvoiceStatus = Schemas["InvoiceStatus"];
export type InvoiceUnit = Schemas["InvoiceUnit"];
export type PaymentMethod = Schemas["PaymentMethod"];
export type InvoiceSummary = Schemas["InvoiceSummary"];
export type Invoice = Schemas["InvoiceRead"];
export type StaffInvoice = Schemas["StaffInvoiceRead"];
export type InvoiceListItem = Schemas["InvoiceListItem"];
export type InvoicePage = Schemas["Page_InvoiceListItem_"];
export type InvoicePdfLink = Schemas["InvoicePdfLink"];
export type PaymentRecord = Schemas["PaymentRecord"];
export type BillingProfile = Schemas["BillingProfileRead"];
export type BillingProfileUpdate = Schemas["BillingProfileUpdate"];

export const USER_ROLES = [
  "CLIENT",
  "MECHANIC",
  "MANAGER",
  "ADMIN",
] as const satisfies readonly UserRole[];

export const STAFF_ROLES = ["MANAGER", "MECHANIC"] as const satisfies readonly UserRole[];
export const ADMIN_ROLES = ["ADMIN"] as const satisfies readonly UserRole[];

export const BAY_TYPES = [
  "GENERAL",
  "LIFT",
  "DIAGNOSTIC",
  "TIRES",
] as const satisfies readonly BayType[];

export const VAT_RATES = ["23", "8", "5", "0"] as const;

export const ORDER_STATUSES = [
  "RECEIVED",
  "DIAGNOSIS",
  "WAITING_FOR_APPROVAL",
  "WAITING_FOR_PARTS",
  "IN_PROGRESS",
  "READY",
  "COMPLETED",
  "CANCELLED",
] as const satisfies readonly OrderStatus[];

export const PART_UNITS = ["PIECE", "SET", "LITER"] as const satisfies readonly QuantityUnit[];

export const MANUAL_MOVEMENT_REASONS = [
  "DELIVERY",
  "CORRECTION",
] as const satisfies readonly ManualMovementReason[];

export const PART_SORT_FIELDS = [
  "name",
  "sku",
  "quantity",
] as const satisfies readonly PartSortField[];

export const ATTACHMENT_CONTENT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const satisfies readonly AttachmentContentType[];

export const PAYMENT_METHODS = [
  "CASH",
  "CARD",
  "TRANSFER",
] as const satisfies readonly PaymentMethod[];

export const INVOICE_STATUSES = ["ISSUED", "PAID"] as const satisfies readonly InvoiceStatus[];

export const MAINTENANCE_KINDS = [
  "OIL_CHANGE",
  "TECHNICAL_INSPECTION",
  "BRAKE_FLUID",
  "AIR_CONDITIONING",
  "TIMING_BELT",
] as const satisfies readonly MaintenanceKind[];
