import uuid
from datetime import date, datetime

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.time import utc_now
from app.models.base import Base, CreatedAtMixin, UUIDPrimaryKeyMixin, string_enum
from app.models.enums import MaintenanceKind, MaintenanceState

ENTRY_DESCRIPTION_MAX_LENGTH = 500
ENTRY_WORKSHOP_NAME_MAX_LENGTH = 200
CYCLE_KEY_MAX_LENGTH = 32


class VehicleServiceEntry(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    __tablename__ = "vehicle_service_entries"
    __table_args__ = (
        Index("ix_vehicle_service_entries_vehicle_id_performed_on", "vehicle_id", "performed_on"),
        CheckConstraint("mileage_km >= 0", name="mileage_not_negative"),
    )

    vehicle_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("vehicles.id", ondelete="CASCADE"),
    )
    performed_on: Mapped[date] = mapped_column(Date())
    mileage_km: Mapped[int | None]
    maintenance_kind: Mapped[MaintenanceKind | None] = mapped_column(
        string_enum(MaintenanceKind, "entry_maintenance_kind"),
    )
    description: Mapped[str] = mapped_column(String(ENTRY_DESCRIPTION_MAX_LENGTH))
    workshop_name: Mapped[str | None] = mapped_column(String(ENTRY_WORKSHOP_NAME_MAX_LENGTH))


class MaintenanceReminder(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "maintenance_reminders"
    __table_args__ = (UniqueConstraint("vehicle_id", "kind", "cycle_key", "state"),)

    vehicle_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("vehicles.id", ondelete="CASCADE"),
    )
    kind: Mapped[MaintenanceKind] = mapped_column(
        string_enum(MaintenanceKind, "reminder_maintenance_kind"),
    )
    state: Mapped[MaintenanceState] = mapped_column(
        string_enum(MaintenanceState, "reminder_state"),
    )
    cycle_key: Mapped[str] = mapped_column(String(CYCLE_KEY_MAX_LENGTH))
    sent_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        server_default=func.now(),
    )
