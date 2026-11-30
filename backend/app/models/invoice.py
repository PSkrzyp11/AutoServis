import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, string_enum
from app.models.enums import InvoiceStatus, InvoiceUnit, PaymentMethod
from app.models.inventory import QUANTITY_PRECISION, QUANTITY_SCALE
from app.models.service_type import MONEY_PRECISION, MONEY_SCALE, VAT_RATE_PRECISION
from app.models.user import User

INVOICE_NUMBER_MAX_LENGTH = 32
PARTY_NAME_MAX_LENGTH = 200
STREET_MAX_LENGTH = 200
CITY_MAX_LENGTH = 100
POSTAL_CODE_LENGTH = 6
TAX_ID_LENGTH = 10
EMAIL_MAX_LENGTH = 320
ITEM_NAME_MAX_LENGTH = 200
PAYMENT_NOTE_MAX_LENGTH = 300
INVOICE_KEY_PREFIX = "invoices"


def money_column() -> Mapped[Decimal]:
    return mapped_column(Numeric(MONEY_PRECISION, MONEY_SCALE))


class BillingProfile(TimestampMixin, Base):
    __tablename__ = "billing_profiles"
    __table_args__ = (
        CheckConstraint(
            "(company_name IS NULL) = (tax_id IS NULL)",
            name="company_with_tax_id",
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    company_name: Mapped[str | None] = mapped_column(String(PARTY_NAME_MAX_LENGTH))
    tax_id: Mapped[str | None] = mapped_column(String(TAX_ID_LENGTH))
    street: Mapped[str] = mapped_column(String(STREET_MAX_LENGTH))
    postal_code: Mapped[str] = mapped_column(String(POSTAL_CODE_LENGTH))
    city: Mapped[str] = mapped_column(String(CITY_MAX_LENGTH))


class InvoiceCounter(Base):
    __tablename__ = "invoice_counters"
    __table_args__ = (CheckConstraint("last_number > 0", name="last_number_positive"),)

    workshop_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("workshops.id", ondelete="CASCADE"),
        primary_key=True,
    )
    year: Mapped[int] = mapped_column(SmallInteger(), primary_key=True)
    month: Mapped[int] = mapped_column(SmallInteger(), primary_key=True)
    last_number: Mapped[int] = mapped_column(Integer())


class Invoice(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "invoices"
    __table_args__ = (
        UniqueConstraint("workshop_id", "number"),
        Index("ix_invoices_workshop_id_issue_date", "workshop_id", "issue_date"),
        Index("ix_invoices_status_issue_date", "status", "issue_date"),
        CheckConstraint("due_date >= issue_date", name="due_after_issue"),
        CheckConstraint(
            "(status = 'PAID') = (paid_at IS NOT NULL AND payment_method IS NOT NULL)",
            name="paid_details",
        ),
    )

    workshop_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("workshops.id", ondelete="RESTRICT"),
    )
    order_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("service_orders.id", ondelete="RESTRICT"),
        unique=True,
    )
    number: Mapped[str] = mapped_column(String(INVOICE_NUMBER_MAX_LENGTH))
    status: Mapped[InvoiceStatus] = mapped_column(
        string_enum(InvoiceStatus, "invoice_status"),
        default=InvoiceStatus.ISSUED,
    )
    issue_date: Mapped[date] = mapped_column(Date())
    sale_date: Mapped[date] = mapped_column(Date())
    due_date: Mapped[date] = mapped_column(Date())

    seller_name: Mapped[str] = mapped_column(String(PARTY_NAME_MAX_LENGTH))
    seller_tax_id: Mapped[str] = mapped_column(String(TAX_ID_LENGTH))
    seller_street: Mapped[str] = mapped_column(String(STREET_MAX_LENGTH))
    seller_postal_code: Mapped[str] = mapped_column(String(POSTAL_CODE_LENGTH))
    seller_city: Mapped[str] = mapped_column(String(CITY_MAX_LENGTH))
    seller_phone: Mapped[str] = mapped_column(String(32))
    seller_email: Mapped[str] = mapped_column(String(EMAIL_MAX_LENGTH))

    buyer_name: Mapped[str] = mapped_column(String(PARTY_NAME_MAX_LENGTH))
    buyer_tax_id: Mapped[str | None] = mapped_column(String(TAX_ID_LENGTH))
    buyer_street: Mapped[str | None] = mapped_column(String(STREET_MAX_LENGTH))
    buyer_postal_code: Mapped[str | None] = mapped_column(String(POSTAL_CODE_LENGTH))
    buyer_city: Mapped[str | None] = mapped_column(String(CITY_MAX_LENGTH))
    buyer_email: Mapped[str] = mapped_column(String(EMAIL_MAX_LENGTH))

    total_net: Mapped[Decimal] = money_column()
    total_vat: Mapped[Decimal] = money_column()
    total_gross: Mapped[Decimal] = money_column()

    issued_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
    )
    payment_method: Mapped[PaymentMethod | None] = mapped_column(
        string_enum(PaymentMethod, "payment_method"),
    )
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    payment_note: Mapped[str | None] = mapped_column(String(PAYMENT_NOTE_MAX_LENGTH))
    payment_recorded_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
    )
    pdf_rendered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    issued_email_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reminder_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    items: Mapped[list["InvoiceItem"]] = relationship(
        back_populates="invoice",
        lazy="raise",
        order_by="InvoiceItem.position",
        cascade="all, delete-orphan",
    )
    issued_by: Mapped[User | None] = relationship(foreign_keys=[issued_by_id], lazy="raise")
    payment_recorded_by: Mapped[User | None] = relationship(
        foreign_keys=[payment_recorded_by_id],
        lazy="raise",
    )

    @property
    def pdf_key(self) -> str:
        return f"{INVOICE_KEY_PREFIX}/{self.workshop_id}/{self.id}.pdf"

    @property
    def pdf_file_name(self) -> str:
        return f"faktura-{self.number.replace('/', '-')}.pdf"


class InvoiceItem(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "invoice_items"
    __table_args__ = (
        UniqueConstraint("invoice_id", "position"),
        CheckConstraint("quantity > 0", name="quantity_positive"),
        CheckConstraint("unit_price_net >= 0", name="price_not_negative"),
    )

    invoice_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("invoices.id", ondelete="CASCADE"),
    )
    position: Mapped[int] = mapped_column(SmallInteger())
    name: Mapped[str] = mapped_column(String(ITEM_NAME_MAX_LENGTH))
    quantity: Mapped[Decimal] = mapped_column(Numeric(QUANTITY_PRECISION, QUANTITY_SCALE))
    unit: Mapped[InvoiceUnit] = mapped_column(string_enum(InvoiceUnit, "invoice_unit"))
    unit_price_net: Mapped[Decimal] = money_column()
    vat_rate: Mapped[Decimal] = mapped_column(Numeric(VAT_RATE_PRECISION, MONEY_SCALE))
    net_amount: Mapped[Decimal] = money_column()
    vat_amount: Mapped[Decimal] = money_column()
    gross_amount: Mapped[Decimal] = money_column()

    invoice: Mapped[Invoice] = relationship(back_populates="items", lazy="raise")
