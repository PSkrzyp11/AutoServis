import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    UniqueConstraint,
    func,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.time import utc_now
from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, string_enum
from app.models.enums import QuantityUnit, StockMovementReason
from app.models.service_type import MONEY_PRECISION, MONEY_SCALE, VAT_RATE_PRECISION
from app.models.user import User

PART_NAME_MAX_LENGTH = 150
PART_SKU_MAX_LENGTH = 64
MOVEMENT_NOTE_MAX_LENGTH = 300
QUANTITY_PRECISION = 10
QUANTITY_SCALE = 2


class Part(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "parts"
    __table_args__ = (
        UniqueConstraint("workshop_id", "sku"),
        CheckConstraint("unit_price_net >= 0", name="price_not_negative"),
        CheckConstraint("vat_rate >= 0 AND vat_rate <= 100", name="vat_rate_range"),
        CheckConstraint("min_quantity >= 0", name="min_quantity_not_negative"),
        Index("ix_parts_workshop_id_name", "workshop_id", "name"),
    )

    workshop_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workshops.id", ondelete="CASCADE"))
    sku: Mapped[str] = mapped_column(String(PART_SKU_MAX_LENGTH))
    name: Mapped[str] = mapped_column(String(PART_NAME_MAX_LENGTH))
    unit: Mapped[QuantityUnit] = mapped_column(string_enum(QuantityUnit, "part_unit"))
    unit_price_net: Mapped[Decimal] = mapped_column(Numeric(MONEY_PRECISION, MONEY_SCALE))
    vat_rate: Mapped[Decimal] = mapped_column(Numeric(VAT_RATE_PRECISION, MONEY_SCALE))
    quantity: Mapped[Decimal] = mapped_column(
        Numeric(QUANTITY_PRECISION, QUANTITY_SCALE),
        default=Decimal(0),
        server_default="0",
    )
    min_quantity: Mapped[Decimal] = mapped_column(
        Numeric(QUANTITY_PRECISION, QUANTITY_SCALE),
        default=Decimal(0),
        server_default="0",
    )
    is_active: Mapped[bool] = mapped_column(default=True, server_default=true())


class StockMovement(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "stock_movements"
    __table_args__ = (
        CheckConstraint("delta <> 0", name="delta_not_zero"),
        Index("ix_stock_movements_part_id_created_at", "part_id", "created_at"),
    )

    part_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("parts.id", ondelete="CASCADE"))
    order_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("service_orders.id", ondelete="SET NULL"),
    )
    estimate_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("estimates.id", ondelete="SET NULL"),
    )
    reason: Mapped[StockMovementReason] = mapped_column(
        string_enum(StockMovementReason, "stock_movement_reason"),
    )
    delta: Mapped[Decimal] = mapped_column(Numeric(QUANTITY_PRECISION, QUANTITY_SCALE))
    quantity_after: Mapped[Decimal] = mapped_column(Numeric(QUANTITY_PRECISION, QUANTITY_SCALE))
    note: Mapped[str | None] = mapped_column(String(MOVEMENT_NOTE_MAX_LENGTH))
    created_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        server_default=func.now(),
    )

    part: Mapped[Part] = relationship(lazy="raise")
    created_by: Mapped[User | None] = relationship(lazy="raise")
