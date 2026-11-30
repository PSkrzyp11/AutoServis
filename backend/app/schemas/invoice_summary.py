import uuid
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict

from app.models.enums import InvoiceStatus
from app.schemas.common import DecimalAmount


class InvoiceSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    number: str
    status: InvoiceStatus
    issue_date: date
    due_date: date
    total_gross: DecimalAmount
    paid_at: datetime | None
