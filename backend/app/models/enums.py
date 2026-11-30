from enum import IntEnum, StrEnum


class UserRole(StrEnum):
    CLIENT = "CLIENT"
    MECHANIC = "MECHANIC"
    MANAGER = "MANAGER"
    ADMIN = "ADMIN"


STAFF_ROLES = frozenset({UserRole.MECHANIC, UserRole.MANAGER})


class BayType(StrEnum):
    GENERAL = "GENERAL"
    LIFT = "LIFT"
    DIAGNOSTIC = "DIAGNOSTIC"
    TIRES = "TIRES"


class AppointmentStatus(StrEnum):
    SCHEDULED = "SCHEDULED"
    CHECKED_IN = "CHECKED_IN"
    CANCELLED = "CANCELLED"
    NO_SHOW = "NO_SHOW"


ACTIVE_APPOINTMENT_STATUSES = frozenset({AppointmentStatus.SCHEDULED, AppointmentStatus.CHECKED_IN})


class OrderStatus(StrEnum):
    RECEIVED = "RECEIVED"
    DIAGNOSIS = "DIAGNOSIS"
    WAITING_FOR_APPROVAL = "WAITING_FOR_APPROVAL"
    WAITING_FOR_PARTS = "WAITING_FOR_PARTS"
    IN_PROGRESS = "IN_PROGRESS"
    READY = "READY"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"


CLOSED_ORDER_STATUSES = frozenset({OrderStatus.COMPLETED, OrderStatus.CANCELLED})


class NotificationType(StrEnum):
    ORDER_STATUS_CHANGED = "ORDER_STATUS_CHANGED"
    ORDER_ASSIGNED = "ORDER_ASSIGNED"
    ESTIMATE_DECIDED = "ESTIMATE_DECIDED"
    LOW_STOCK = "LOW_STOCK"
    ORDER_MESSAGE = "ORDER_MESSAGE"
    MAINTENANCE_DUE = "MAINTENANCE_DUE"


class QuantityUnit(StrEnum):
    PIECE = "PIECE"
    SET = "SET"
    LITER = "LITER"
    HOUR = "HOUR"


PART_UNITS = frozenset({QuantityUnit.PIECE, QuantityUnit.SET, QuantityUnit.LITER})


class StockMovementReason(StrEnum):
    DELIVERY = "DELIVERY"
    CORRECTION = "CORRECTION"
    ESTIMATE_ACCEPTED = "ESTIMATE_ACCEPTED"


class EstimateStatus(StrEnum):
    DRAFT = "DRAFT"
    SENT = "SENT"
    ACCEPTED = "ACCEPTED"
    REJECTED = "REJECTED"


OPEN_ESTIMATE_STATUSES = frozenset({EstimateStatus.DRAFT, EstimateStatus.SENT})


class EstimateItemType(StrEnum):
    PART = "PART"
    LABOR = "LABOR"


class EstimateDecision(StrEnum):
    ACCEPT = "ACCEPT"
    REJECT = "REJECT"


class IsoWeekday(IntEnum):
    MONDAY = 1
    TUESDAY = 2
    WEDNESDAY = 3
    THURSDAY = 4
    FRIDAY = 5
    SATURDAY = 6
    SUNDAY = 7


class AttachmentStatus(StrEnum):
    PENDING_UPLOAD = "PENDING_UPLOAD"
    PROCESSING = "PROCESSING"
    READY = "READY"
    FAILED = "FAILED"


class AttachmentContentType(StrEnum):
    JPEG = "image/jpeg"
    PNG = "image/png"
    WEBP = "image/webp"


class InvoiceStatus(StrEnum):
    ISSUED = "ISSUED"
    PAID = "PAID"


class PaymentMethod(StrEnum):
    CASH = "CASH"
    CARD = "CARD"
    TRANSFER = "TRANSFER"


class InvoiceUnit(StrEnum):
    SERVICE = "SERVICE"
    PIECE = "PIECE"
    SET = "SET"
    LITER = "LITER"
    HOUR = "HOUR"


class MaintenanceKind(StrEnum):
    OIL_CHANGE = "OIL_CHANGE"
    TECHNICAL_INSPECTION = "TECHNICAL_INSPECTION"
    BRAKE_FLUID = "BRAKE_FLUID"
    AIR_CONDITIONING = "AIR_CONDITIONING"
    TIMING_BELT = "TIMING_BELT"


class MaintenanceState(StrEnum):
    OK = "OK"
    DUE_SOON = "DUE_SOON"
    OVERDUE = "OVERDUE"
    UNKNOWN = "UNKNOWN"
