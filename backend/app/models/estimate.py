import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    SmallInteger,
    String,
    UniqueConstraint,
    false,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, string_enum
from app.models.enums import EstimateItemType, EstimateStatus, QuantityUnit
from app.models.inventory import QUANTITY_PRECISION, QUANTITY_SCALE, Part
from app.models.service_order import ServiceOrder
from app.models.service_type import MONEY_PRECISION, MONEY_SCALE, VAT_RATE_PRECISION
from app.models.user import User

ITEM_NAME_MAX_LENGTH = 200
DECISION_NOTE_MAX_LENGTH = 500
OPEN_ESTIMATE_CONDITION = "status IN ('DRAFT', 'SENT')"
ZERO_AMOUNT = Decimal(0)


class Estimate(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "estimates"
    __table_args__ = (
        UniqueConstraint("order_id", "version"),
        Index(
            "uq_estimates_order_id_open",
            "order_id",
            unique=True,
            postgresql_where=text(OPEN_ESTIMATE_CONDITION),
        ),
        CheckConstraint("version > 0", name="version_positive"),
    )

    order_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("service_orders.id", ondelete="CASCADE"),
    )
    version: Mapped[int] = mapped_column(SmallInteger)
    status: Mapped[EstimateStatus] = mapped_column(
        string_enum(EstimateStatus, "estimate_status"),
        default=EstimateStatus.DRAFT,
    )
    labor_net: Mapped[Decimal] = mapped_column(
        Numeric(MONEY_PRECISION, MONEY_SCALE),
        default=ZERO_AMOUNT,
    )
    parts_net: Mapped[Decimal] = mapped_column(
        Numeric(MONEY_PRECISION, MONEY_SCALE),
        default=ZERO_AMOUNT,
    )
    total_net: Mapped[Decimal] = mapped_column(
        Numeric(MONEY_PRECISION, MONEY_SCALE),
        default=ZERO_AMOUNT,
    )
    total_vat: Mapped[Decimal] = mapped_column(
        Numeric(MONEY_PRECISION, MONEY_SCALE),
        default=ZERO_AMOUNT,
    )
    total_gross: Mapped[Decimal] = mapped_column(
        Numeric(MONEY_PRECISION, MONEY_SCALE),
        default=ZERO_AMOUNT,
    )
    created_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
    )
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    decided_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
    )
    decided_on_behalf: Mapped[bool] = mapped_column(default=False, server_default=false())
    decision_note: Mapped[str | None] = mapped_column(String(DECISION_NOTE_MAX_LENGTH))

    order: Mapped[ServiceOrder] = relationship(lazy="raise")
    created_by: Mapped[User | None] = relationship(foreign_keys=[created_by_id], lazy="raise")
    decided_by: Mapped[User | None] = relationship(foreign_keys=[decided_by_id], lazy="raise")
    items: Mapped[list["EstimateItem"]] = relationship(
        back_populates="estimate",
        lazy="raise",
        order_by="EstimateItem.position",
        cascade="all, delete-orphan",
    )


class EstimateItem(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "estimate_items"
    __table_args__ = (
        UniqueConstraint("estimate_id", "position"),
        CheckConstraint("quantity > 0", name="quantity_positive"),
        CheckConstraint("unit_price_net >= 0", name="price_not_negative"),
        CheckConstraint("type = 'LABOR' OR part_id IS NOT NULL", name="part_required"),
    )

    estimate_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("estimates.id", ondelete="CASCADE"),
    )
    position: Mapped[int] = mapped_column(SmallInteger)
    type: Mapped[EstimateItemType] = mapped_column(
        string_enum(EstimateItemType, "estimate_item_type"),
    )
    part_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("parts.id", ondelete="RESTRICT"),
    )
    name: Mapped[str] = mapped_column(String(ITEM_NAME_MAX_LENGTH))
    quantity: Mapped[Decimal] = mapped_column(Numeric(QUANTITY_PRECISION, QUANTITY_SCALE))
    unit: Mapped[QuantityUnit] = mapped_column(string_enum(QuantityUnit, "estimate_item_unit"))
    unit_price_net: Mapped[Decimal] = mapped_column(Numeric(MONEY_PRECISION, MONEY_SCALE))
    vat_rate: Mapped[Decimal] = mapped_column(Numeric(VAT_RATE_PRECISION, MONEY_SCALE))
    net_amount: Mapped[Decimal] = mapped_column(Numeric(MONEY_PRECISION, MONEY_SCALE))
    vat_amount: Mapped[Decimal] = mapped_column(Numeric(MONEY_PRECISION, MONEY_SCALE))
    gross_amount: Mapped[Decimal] = mapped_column(Numeric(MONEY_PRECISION, MONEY_SCALE))

    estimate: Mapped[Estimate] = relationship(back_populates="items", lazy="raise")
    part: Mapped[Part | None] = relationship(lazy="raise")
