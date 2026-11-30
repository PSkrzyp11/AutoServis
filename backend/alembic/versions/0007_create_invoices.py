from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ENUM_LENGTH = 32
INVOICE_STATUSES = ("ISSUED", "PAID")
PAYMENT_METHODS = ("CASH", "CARD", "TRANSFER")
INVOICE_UNITS = ("SERVICE", "PIECE", "SET", "LITER", "HOUR")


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


def timestamp(name: str) -> sa.Column[object]:
    return sa.Column(
        name,
        sa.DateTime(timezone=True),
        server_default=sa.func.now(),
        nullable=False,
    )


def optional_timestamp(name: str) -> sa.Column[object]:
    return sa.Column(name, sa.DateTime(timezone=True), nullable=True)


def upgrade() -> None:
    op.create_table(
        "billing_profiles",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("company_name", sa.String(length=200), nullable=True),
        sa.Column("tax_id", sa.String(length=10), nullable=True),
        sa.Column("street", sa.String(length=200), nullable=False),
        sa.Column("postal_code", sa.String(length=6), nullable=False),
        sa.Column("city", sa.String(length=100), nullable=False),
        timestamp("created_at"),
        timestamp("updated_at"),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_billing_profiles_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_billing_profiles")),
        sa.CheckConstraint(
            "(company_name IS NULL) = (tax_id IS NULL)",
            name=op.f("ck_billing_profiles_company_with_tax_id"),
        ),
    )

    op.create_table(
        "invoice_counters",
        sa.Column("workshop_id", sa.Uuid(), nullable=False),
        sa.Column("year", sa.SmallInteger(), nullable=False),
        sa.Column("month", sa.SmallInteger(), nullable=False),
        sa.Column("last_number", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["workshop_id"],
            ["workshops.id"],
            name=op.f("fk_invoice_counters_workshop_id_workshops"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint(
            "workshop_id",
            "year",
            "month",
            name=op.f("pk_invoice_counters"),
        ),
        sa.CheckConstraint(
            "last_number > 0",
            name=op.f("ck_invoice_counters_last_number_positive"),
        ),
    )

    op.create_table(
        "invoices",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("workshop_id", sa.Uuid(), nullable=False),
        sa.Column("order_id", sa.Uuid(), nullable=False),
        sa.Column("number", sa.String(length=32), nullable=False),
        sa.Column("status", string_enum(INVOICE_STATUSES, "invoice_status"), nullable=False),
        sa.Column("issue_date", sa.Date(), nullable=False),
        sa.Column("sale_date", sa.Date(), nullable=False),
        sa.Column("due_date", sa.Date(), nullable=False),
        sa.Column("seller_name", sa.String(length=200), nullable=False),
        sa.Column("seller_tax_id", sa.String(length=10), nullable=False),
        sa.Column("seller_street", sa.String(length=200), nullable=False),
        sa.Column("seller_postal_code", sa.String(length=6), nullable=False),
        sa.Column("seller_city", sa.String(length=100), nullable=False),
        sa.Column("seller_phone", sa.String(length=32), nullable=False),
        sa.Column("seller_email", sa.String(length=320), nullable=False),
        sa.Column("buyer_name", sa.String(length=200), nullable=False),
        sa.Column("buyer_tax_id", sa.String(length=10), nullable=True),
        sa.Column("buyer_street", sa.String(length=200), nullable=True),
        sa.Column("buyer_postal_code", sa.String(length=6), nullable=True),
        sa.Column("buyer_city", sa.String(length=100), nullable=True),
        sa.Column("buyer_email", sa.String(length=320), nullable=False),
        money("total_net"),
        money("total_vat"),
        money("total_gross"),
        sa.Column("issued_by_id", sa.Uuid(), nullable=True),
        sa.Column(
            "payment_method",
            string_enum(PAYMENT_METHODS, "payment_method"),
            nullable=True,
        ),
        optional_timestamp("paid_at"),
        sa.Column("payment_note", sa.String(length=300), nullable=True),
        sa.Column("payment_recorded_by_id", sa.Uuid(), nullable=True),
        optional_timestamp("pdf_rendered_at"),
        optional_timestamp("issued_email_sent_at"),
        optional_timestamp("reminder_sent_at"),
        timestamp("created_at"),
        timestamp("updated_at"),
        sa.ForeignKeyConstraint(
            ["workshop_id"],
            ["workshops.id"],
            name=op.f("fk_invoices_workshop_id_workshops"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["order_id"],
            ["service_orders.id"],
            name=op.f("fk_invoices_order_id_service_orders"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["issued_by_id"],
            ["users.id"],
            name=op.f("fk_invoices_issued_by_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["payment_recorded_by_id"],
            ["users.id"],
            name=op.f("fk_invoices_payment_recorded_by_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_invoices")),
        sa.UniqueConstraint("order_id", name=op.f("uq_invoices_order_id")),
        sa.UniqueConstraint("workshop_id", "number", name=op.f("uq_invoices_workshop_id_number")),
        sa.CheckConstraint("due_date >= issue_date", name=op.f("ck_invoices_due_after_issue")),
        sa.CheckConstraint(
            "(status = 'PAID') = (paid_at IS NOT NULL AND payment_method IS NOT NULL)",
            name=op.f("ck_invoices_paid_details"),
        ),
    )
    op.create_index(
        "ix_invoices_workshop_id_issue_date",
        "invoices",
        ["workshop_id", "issue_date"],
    )
    op.create_index("ix_invoices_status_issue_date", "invoices", ["status", "issue_date"])

    op.create_table(
        "invoice_items",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("invoice_id", sa.Uuid(), nullable=False),
        sa.Column("position", sa.SmallInteger(), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("quantity", sa.Numeric(10, 2), nullable=False),
        sa.Column("unit", string_enum(INVOICE_UNITS, "invoice_unit"), nullable=False),
        money("unit_price_net"),
        sa.Column("vat_rate", sa.Numeric(5, 2), nullable=False),
        money("net_amount"),
        money("vat_amount"),
        money("gross_amount"),
        sa.ForeignKeyConstraint(
            ["invoice_id"],
            ["invoices.id"],
            name=op.f("fk_invoice_items_invoice_id_invoices"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_invoice_items")),
        sa.UniqueConstraint(
            "invoice_id",
            "position",
            name=op.f("uq_invoice_items_invoice_id_position"),
        ),
        sa.CheckConstraint("quantity > 0", name=op.f("ck_invoice_items_quantity_positive")),
        sa.CheckConstraint(
            "unit_price_net >= 0",
            name=op.f("ck_invoice_items_price_not_negative"),
        ),
    )


def downgrade() -> None:
    op.drop_table("invoice_items")
    op.drop_index("ix_invoices_status_issue_date", table_name="invoices")
    op.drop_index("ix_invoices_workshop_id_issue_date", table_name="invoices")
    op.drop_table("invoices")
    op.drop_table("invoice_counters")
    op.drop_table("billing_profiles")
