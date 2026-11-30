from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ENUM_LENGTH = 32
MAINTENANCE_KINDS = (
    "OIL_CHANGE",
    "TECHNICAL_INSPECTION",
    "BRAKE_FLUID",
    "AIR_CONDITIONING",
    "TIMING_BELT",
)
MAINTENANCE_STATES = ("OK", "DUE_SOON", "OVERDUE", "UNKNOWN")
NOTIFICATION_TYPE_CONSTRAINT = "ck_notifications_notification_type"
PREVIOUS_NOTIFICATION_TYPES = (
    "ORDER_STATUS_CHANGED",
    "ORDER_ASSIGNED",
    "ESTIMATE_DECIDED",
    "LOW_STOCK",
    "ORDER_MESSAGE",
)
NOTIFICATION_TYPES = (*PREVIOUS_NOTIFICATION_TYPES, "MAINTENANCE_DUE")


def string_enum(values: Sequence[str], name: str) -> sa.Enum:
    return sa.Enum(
        *values,
        name=name,
        native_enum=False,
        create_constraint=True,
        length=ENUM_LENGTH,
    )


def notification_type_check(values: Sequence[str]) -> str:
    listed = ", ".join(f"'{value}'" for value in values)
    return f"type IN ({listed})"


def upgrade() -> None:
    op.add_column("service_orders", sa.Column("intake_mileage_km", sa.Integer(), nullable=True))
    op.create_check_constraint(
        op.f("ck_service_orders_intake_mileage_not_negative"),
        "service_orders",
        "intake_mileage_km >= 0",
    )
    op.add_column(
        "service_types",
        sa.Column(
            "maintenance_kind",
            string_enum(MAINTENANCE_KINDS, "service_maintenance_kind"),
            nullable=True,
        ),
    )
    op.add_column(
        "vehicles",
        sa.Column(
            "maintenance_reminders_enabled",
            sa.Boolean(),
            server_default=sa.true(),
            nullable=False,
        ),
    )

    op.create_table(
        "vehicle_service_entries",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vehicle_id", sa.Uuid(), nullable=False),
        sa.Column("performed_on", sa.Date(), nullable=False),
        sa.Column("mileage_km", sa.Integer(), nullable=True),
        sa.Column(
            "maintenance_kind",
            string_enum(MAINTENANCE_KINDS, "entry_maintenance_kind"),
            nullable=True,
        ),
        sa.Column("description", sa.String(length=500), nullable=False),
        sa.Column("workshop_name", sa.String(length=200), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["vehicle_id"],
            ["vehicles.id"],
            name=op.f("fk_vehicle_service_entries_vehicle_id_vehicles"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_vehicle_service_entries")),
        sa.CheckConstraint(
            "mileage_km >= 0",
            name=op.f("ck_vehicle_service_entries_mileage_not_negative"),
        ),
    )
    op.create_index(
        "ix_vehicle_service_entries_vehicle_id_performed_on",
        "vehicle_service_entries",
        ["vehicle_id", "performed_on"],
    )

    op.create_table(
        "maintenance_reminders",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vehicle_id", sa.Uuid(), nullable=False),
        sa.Column(
            "kind",
            string_enum(MAINTENANCE_KINDS, "reminder_maintenance_kind"),
            nullable=False,
        ),
        sa.Column("state", string_enum(MAINTENANCE_STATES, "reminder_state"), nullable=False),
        sa.Column("cycle_key", sa.String(length=32), nullable=False),
        sa.Column(
            "sent_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["vehicle_id"],
            ["vehicles.id"],
            name=op.f("fk_maintenance_reminders_vehicle_id_vehicles"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_maintenance_reminders")),
        sa.UniqueConstraint(
            "vehicle_id",
            "kind",
            "cycle_key",
            "state",
            name=op.f("uq_maintenance_reminders_vehicle_id_kind_cycle_key_state"),
        ),
    )

    op.drop_constraint(op.f(NOTIFICATION_TYPE_CONSTRAINT), "notifications", type_="check")
    op.create_check_constraint(
        op.f(NOTIFICATION_TYPE_CONSTRAINT),
        "notifications",
        notification_type_check(NOTIFICATION_TYPES),
    )


def downgrade() -> None:
    op.execute(sa.text("DELETE FROM notifications WHERE type = 'MAINTENANCE_DUE'"))
    op.drop_constraint(op.f(NOTIFICATION_TYPE_CONSTRAINT), "notifications", type_="check")
    op.create_check_constraint(
        op.f(NOTIFICATION_TYPE_CONSTRAINT),
        "notifications",
        notification_type_check(PREVIOUS_NOTIFICATION_TYPES),
    )
    op.drop_table("maintenance_reminders")
    op.drop_index(
        "ix_vehicle_service_entries_vehicle_id_performed_on",
        table_name="vehicle_service_entries",
    )
    op.drop_table("vehicle_service_entries")
    op.drop_column("vehicles", "maintenance_reminders_enabled")
    op.drop_column("service_types", "maintenance_kind")
    op.drop_constraint(
        op.f("ck_service_orders_intake_mileage_not_negative"),
        "service_orders",
        type_="check",
    )
    op.drop_column("service_orders", "intake_mileage_km")
