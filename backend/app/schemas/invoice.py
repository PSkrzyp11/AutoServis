import uuid
from datetime import date, datetime
from typing import Annotated, Self

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.models.enums import InvoiceUnit, PaymentMethod
from app.models.invoice import (
    CITY_MAX_LENGTH,
    PARTY_NAME_MAX_LENGTH,
    PAYMENT_NOTE_MAX_LENGTH,
    STREET_MAX_LENGTH,
)
from app.schemas.common import DecimalAmount, PostalCode, TaxId
from app.schemas.inventory import DecimalQuantity
from app.schemas.invoice_summary import InvoiceSummary
from app.schemas.order import OrderPerson

TEXT_MIN_LENGTH = 2

CompanyName = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=TEXT_MIN_LENGTH,
        max_length=PARTY_NAME_MAX_LENGTH,
    ),
]
Street = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=TEXT_MIN_LENGTH,
        max_length=STREET_MAX_LENGTH,
    ),
]
City = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, min_length=TEXT_MIN_LENGTH, max_length=CITY_MAX_LENGTH
    ),
]
PaymentNote = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=PAYMENT_NOTE_MAX_LENGTH),
]


class BillingProfileUpdate(BaseModel):
    company_name: CompanyName | None = Field(
        default=None,
        description="Company name, required together with the tax identification number",
    )
    tax_id: TaxId | None = Field(default=None, description="Polish tax identification number")
    street: Street
    postal_code: PostalCode = Field(description="Postal code in the 00-000 format")
    city: City

    @model_validator(mode="after")
    def require_company_with_tax_id(self) -> Self:
        if (self.company_name is None) != (self.tax_id is None):
            message = "Company name and tax identification number go together"
            raise ValueError(message)
        return self


class BillingProfileRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    company_name: str | None
    tax_id: str | None
    street: str
    postal_code: str
    city: str


class InvoiceItemRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    position: int
    name: str
    quantity: DecimalQuantity
    unit: InvoiceUnit
    unit_price_net: DecimalAmount
    vat_rate: DecimalAmount
    net_amount: DecimalAmount
    vat_amount: DecimalAmount
    gross_amount: DecimalAmount


class VatSummaryRead(BaseModel):
    vat_rate: DecimalAmount
    net_amount: DecimalAmount
    vat_amount: DecimalAmount
    gross_amount: DecimalAmount


class InvoiceParty(BaseModel):
    name: str
    tax_id: str | None
    street: str | None
    postal_code: str | None
    city: str | None


class InvoiceListItem(InvoiceSummary):
    order_id: uuid.UUID
    buyer_name: str
    payment_method: PaymentMethod | None


class InvoiceRead(InvoiceSummary):
    sale_date: date
    seller: InvoiceParty
    seller_phone: str
    seller_email: str
    buyer: InvoiceParty
    buyer_email: str
    items: list[InvoiceItemRead]
    vat_summary: list[VatSummaryRead]
    total_net: DecimalAmount
    total_vat: DecimalAmount
    payment_method: PaymentMethod | None
    pdf_ready: bool = Field(description="The PDF document was generated and can be downloaded")


class StaffInvoiceRead(InvoiceRead):
    order_id: uuid.UUID
    issued_by: OrderPerson | None = Field(description="Null when issued automatically")
    payment_recorded_by: OrderPerson | None
    payment_note: str | None
    reminder_sent_at: datetime | None


class PaymentRecord(BaseModel):
    method: PaymentMethod
    note: PaymentNote | None = None


class InvoicePdfLink(BaseModel):
    url: str = Field(description="Short lived link to the PDF document")
    file_name: str
    expires_in_seconds: int
