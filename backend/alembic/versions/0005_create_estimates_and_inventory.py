from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ENUM_LENGTH = 32
PART_UNITS = ("PIECE", "SET", "LITER", "HOUR")
MOVEMENT_REASONS = ("DELIVERY", "CORRECTION", "ESTIMATE_ACCEPTED")
ESTIMATE_STATUSES = ("DRAFT", "SENT", "ACCEPTED", "REJECTED")
ITEM_TYPES = ("PART", "LABOR")
NOTIFICATION_TYPE_CONSTRAINT = "ck_notifications_notification_type"
PREVIOUS_NOTIFICATION_TYPES = ("ORDER_STATUS_CHANGED", "ORDER_ASSIGNED")
NOTIFICATION_TYPES = (*PREVIOUS_NOTIFICATION_TYPES, "ESTIMATE_DECIDED", "LOW_STOCK")


def string_enum(values: Sequence[str], name: str) -> sa.Enum:
    return sa.Enum(
        *values,
        name=name,
        native_enum=False,
        create_constraint=True,
        length=ENUM_LENGTH,
    )


def money(name: str) -> sa.Column[object]:
    return sa.Column(name, sa.Numeric(12, 2), nullable=False)


def quantity(name: str) -> sa.Column[object]:
    return sa.Column(name, sa.Numeric(10, 2), nullable=False)


def timestamp(name: str) -> sa.Column[object]:
    return sa.Column(
        name,
        sa.DateTime(timezone=True),
        server_default=sa.func.now(),
        nullable=False,
    )


def notification_type_check(values: Sequence[str]) -> str:
    listed = ", ".join(f"'{value}'" for value in values)
    return f"type IN ({listed})"


def upgrade() -> None:
    op.add_column(
        "workshops",
        sa.Column(
            "labor_rate_net",
            sa.Numeric(12, 2),
            server_default="150.00",
            nullable=False,
        ),
    )

    op.create_table(
        "parts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("workshop_id", sa.Uuid(), nullable=False),
        sa.Column("sku", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("unit", string_enum(PART_UNITS, "part_unit"), nullable=False),
        money("unit_price_net"),
        sa.Column("vat_rate", sa.Numeric(5, 2), nullable=False),
        sa.Column("quantity", sa.Numeric(10, 2), server_default="0", nullable=False),
        sa.Column("min_quantity", sa.Numeric(10, 2), server_default="0", nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
        timestamp("created_at"),
        timestamp("updated_at"),
        sa.ForeignKeyConstraint(
            ["workshop_id"],
            ["workshops.id"],
            name=op.f("fk_parts_workshop_id_workshops"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_parts")),
        sa.UniqueConstraint("workshop_id", "sku", name=op.f("uq_parts_workshop_id_sku")),
        sa.CheckConstraint("unit_price_net >= 0", name=op.f("ck_parts_price_not_negative")),
        sa.CheckConstraint(
            "vat_rate >= 0 AND vat_rate <= 100",
            name=op.f("ck_parts_vat_rate_range"),
        ),
        sa.CheckConstraint(
            "min_quantity >= 0",
            name=op.f("ck_parts_min_quantity_not_negative"),
        ),
    )
    op.create_index("ix_parts_workshop_id_name", "parts", ["workshop_id", "name"])

    op.create_table(
        "estimates",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("order_id", sa.Uuid(), nullable=False),
        sa.Column("version", sa.SmallInteger(), nullable=False),
        sa.Column("status", string_enum(ESTIMATE_STATUSES, "estimate_status"), nullable=False),
        money("labor_net"),
        money("parts_net"),
        money("total_net"),
        money("total_vat"),
        money("total_gross"),
        sa.Column("created_by_id", sa.Uuid(), nullable=True),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("decided_by_id", sa.Uuid(), nullable=True),
        sa.Column(
            "decided_on_behalf",
            sa.Boolean(),
            server_default=sa.false(),
            nullable=False,
        ),
        sa.Column("decision_note", sa.String(length=500), nullable=True),
        timestamp("created_at"),
        timestamp("updated_at"),
        sa.ForeignKeyConstraint(
            ["order_id"],
            ["service_orders.id"],
            name=op.f("fk_estimates_order_id_service_orders"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["created_by_id"],
            ["users.id"],
            name=op.f("fk_estimates_created_by_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["decided_by_id"],
            ["users.id"],
            name=op.f("fk_estimates_decided_by_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_estimates")),
        sa.UniqueConstraint("order_id", "version", name=op.f("uq_estimates_order_id_version")),
        sa.CheckConstraint("version > 0", name=op.f("ck_estimates_version_positive")),
    )
    op.create_index(
        "uq_estimates_order_id_open",
        "estimates",
        ["order_id"],
        unique=True,
        postgresql_where=sa.text("status IN ('DRAFT', 'SENT')"),
    )

    op.create_table(
        "estimate_items",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("estimate_id", sa.Uuid(), nullable=False),
        sa.Column("position", sa.SmallInteger(), nullable=False),
        sa.Column("type", string_enum(ITEM_TYPES, "estimate_item_type"), nullable=False),
        sa.Column("part_id", sa.Uuid(), nullable=True),
        sa.Column("name", sa.String(length=200), nullable=False),
        quantity("quantity"),
        sa.Column("unit", string_enum(PART_UNITS, "estimate_item_unit"), nullable=False),
        money("unit_price_net"),
        sa.Column("vat_rate", sa.Numeric(5, 2), nullable=False),
        money("net_amount"),
        money("vat_amount"),
        money("gross_amount"),
        sa.ForeignKeyConstraint(
            ["estimate_id"],
            ["estimates.id"],
            name=op.f("fk_estimate_items_estimate_id_estimates"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["part_id"],
            ["parts.id"],
            name=op.f("fk_estimate_items_part_id_parts"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_estimate_items")),
        sa.UniqueConstraint(
            "estimate_id",
            "position",
            name=op.f("uq_estimate_items_estimate_id_position"),
        ),
        sa.CheckConstraint("quantity > 0", name=op.f("ck_estimate_items_quantity_positive")),
        sa.CheckConstraint(
            "unit_price_net >= 0",
            name=op.f("ck_estimate_items_price_not_negative"),
        ),
        sa.CheckConstraint(
            "type = 'LABOR' OR part_id IS NOT NULL",
            name=op.f("ck_estimate_items_part_required"),
        ),
    )

    op.create_table(
        "stock_movements",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("part_id", sa.Uuid(), nullable=False),
        sa.Column("order_id", sa.Uuid(), nullable=True),
        sa.Column("estimate_id", sa.Uuid(), nullable=True),
        sa.Column(
            "reason",
            string_enum(MOVEMENT_REASONS, "stock_movement_reason"),
            nullable=False,
        ),
        quantity("delta"),
        quantity("quantity_after"),
        sa.Column("note", sa.String(length=300), nullable=True),
        sa.Column("created_by_id", sa.Uuid(), nullable=True),
        timestamp("created_at"),
        sa.ForeignKeyConstraint(
            ["part_id"],
            ["parts.id"],
            name=op.f("fk_stock_movements_part_id_parts"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["order_id"],
            ["service_orders.id"],
            name=op.f("fk_stock_movements_order_id_service_orders"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["estimate_id"],
            ["estimates.id"],
            name=op.f("fk_stock_movements_estimate_id_estimates"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["created_by_id"],
            ["users.id"],
            name=op.f("fk_stock_movements_created_by_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_stock_movements")),
        sa.CheckConstraint("delta <> 0", name=op.f("ck_stock_movements_delta_not_zero")),
    )
    op.create_index(
        "ix_stock_movements_part_id_created_at",
        "stock_movements",
        ["part_id", "created_at"],
    )

    op.drop_constraint(op.f(NOTIFICATION_TYPE_CONSTRAINT), "notifications", type_="check")
    op.create_check_constraint(
        op.f(NOTIFICATION_TYPE_CONSTRAINT),
        "notifications",
        notification_type_check(NOTIFICATION_TYPES),
    )


def downgrade() -> None:
    op.execute(sa.text("DELETE FROM notifications WHERE type IN ('ESTIMATE_DECIDED', 'LOW_STOCK')"))
    op.drop_constraint(op.f(NOTIFICATION_TYPE_CONSTRAINT), "notifications", type_="check")
    op.create_check_constraint(
        op.f(NOTIFICATION_TYPE_CONSTRAINT),
        "notifications",
        notification_type_check(PREVIOUS_NOTIFICATION_TYPES),
    )
    op.drop_index("ix_stock_movements_part_id_created_at", table_name="stock_movements")
    op.drop_table("stock_movements")
    op.drop_table("estimate_items")
    op.drop_index("uq_estimates_order_id_open", table_name="estimates")
    op.drop_table("estimates")
    op.drop_index("ix_parts_workshop_id_name", table_name="parts")
    op.drop_table("parts")
    op.drop_column("workshops", "labor_rate_net")
