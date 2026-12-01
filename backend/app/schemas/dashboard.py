import uuid
from datetime import date
from enum import StrEnum

from pydantic import BaseModel, Field

from app.models.enums import OrderStatus
from app.schemas.common import DecimalAmount


class SeriesGranularity(StrEnum):
    DAY = "DAY"
    WEEK = "WEEK"


class DashboardPeriod(BaseModel):
    from_date: date
    to_date: date


class RevenueMetrics(BaseModel):
    invoiced_gross: DecimalAmount = Field(
        description="Gross total of invoices issued in the period"
    )
    invoice_count: int
    paid_gross: DecimalAmount = Field(description="Gross total of payments recorded in the period")


class OrderMetrics(BaseModel):
    opened: int = Field(description="Orders opened at check-in in the period")
    completed: int
    cancelled: int
    average_repair_hours: float | None = Field(
        description="Mean time from check-in to completion of orders completed in the period"
    )
    median_repair_hours: float | None


class EstimateMetrics(BaseModel):
    accepted: int
    rejected: int
    acceptance_rate: float | None = Field(description="Accepted share of decided estimates, 0 to 1")


class AppointmentMetrics(BaseModel):
    finished: int = Field(description="Appointments in the period that were checked in or missed")
    no_show: int
    no_show_rate: float | None = Field(description="Missed share of finished appointments, 0 to 1")


class PeriodMetrics(BaseModel):
    revenue: RevenueMetrics
    orders: OrderMetrics
    estimates: EstimateMetrics
    appointments: AppointmentMetrics


class RevenuePoint(BaseModel):
    period_start: date = Field(description="First day of the bucket")
    invoiced_gross: DecimalAmount
    paid_gross: DecimalAmount


class StatusCount(BaseModel):
    status: OrderStatus
    count: int


class MechanicWorkload(BaseModel):
    mechanic_id: uuid.UUID
    full_name: str
    open_orders: int
    completed_orders: int = Field(description="Orders completed in the period")


class TopService(BaseModel):
    service_type_id: uuid.UUID
    name: str
    completed_orders: int
    invoiced_gross: DecimalAmount = Field(description="Gross total of invoices of those orders")


class WorkshopSnapshot(BaseModel):
    open_orders_by_status: list[StatusCount]
    unassigned_open_orders: int
    outstanding_gross: DecimalAmount = Field(description="Gross total of all unpaid invoices")
    outstanding_count: int
    appointments_today: int
    appointments_tomorrow: int
    low_stock_parts: int


class WorkshopDashboard(BaseModel):
    period: DashboardPeriod
    previous_period: DashboardPeriod = Field(
        description="Period of the same length right before, used for comparison"
    )
    current: PeriodMetrics
    previous: PeriodMetrics
    granularity: SeriesGranularity
    revenue_series: list[RevenuePoint]
    top_services: list[TopService]
    mechanics: list[MechanicWorkload]
    snapshot: WorkshopSnapshot
