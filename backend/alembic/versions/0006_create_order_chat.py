from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ENUM_LENGTH = 32
ATTACHMENT_STATUSES = ("PENDING_UPLOAD", "PROCESSING", "READY", "FAILED")
ATTACHMENT_CONTENT_TYPES = ("image/jpeg", "image/png", "image/webp")
NOTIFICATION_TYPE_CONSTRAINT = "ck_notifications_notification_type"
PREVIOUS_NOTIFICATION_TYPES = (
    "ORDER_STATUS_CHANGED",
    "ORDER_ASSIGNED",
    "ESTIMATE_DECIDED",
    "LOW_STOCK",
)
NOTIFICATION_TYPES = (*PREVIOUS_NOTIFICATION_TYPES, "ORDER_MESSAGE")


def string_enum(values: Sequence[str], name: str) -> sa.Enum:
    return sa.Enum(
        *values,
        name=name,
        native_enum=False,
        create_constraint=True,
        length=ENUM_LENGTH,
    )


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
    op.create_table(
        "order_messages",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("order_id", sa.Uuid(), nullable=False),
        sa.Column("author_id", sa.Uuid(), nullable=True),
        sa.Column("sent_by_client", sa.Boolean(), nullable=False),
        sa.Column("body", sa.Text(), nullable=True),
        timestamp("created_at"),
        sa.ForeignKeyConstraint(
            ["order_id"],
            ["service_orders.id"],
            name=op.f("fk_order_messages_order_id_service_orders"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["author_id"],
            ["users.id"],
            name=op.f("fk_order_messages_author_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_order_messages")),
    )
    op.create_index(
        "ix_order_messages_order_id_created_at",
        "order_messages",
        ["order_id", "created_at"],
    )

    op.create_table(
        "message_attachments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("order_id", sa.Uuid(), nullable=False),
        sa.Column("uploaded_by_id", sa.Uuid(), nullable=True),
        sa.Column("message_id", sa.Uuid(), nullable=True),
        sa.Column(
            "status",
            string_enum(ATTACHMENT_STATUSES, "attachment_status"),
            nullable=False,
        ),
        sa.Column(
            "content_type",
            string_enum(ATTACHMENT_CONTENT_TYPES, "attachment_content_type"),
            nullable=False,
        ),
        sa.Column("file_name", sa.String(length=200), nullable=False),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("position", sa.SmallInteger(), nullable=True),
        sa.Column("width", sa.Integer(), nullable=True),
        sa.Column("height", sa.Integer(), nullable=True),
        sa.Column("processed_at", sa.DateTime(timezone=True), nullable=True),
        timestamp("created_at"),
        timestamp("updated_at"),
        sa.ForeignKeyConstraint(
            ["order_id"],
            ["service_orders.id"],
            name=op.f("fk_message_attachments_order_id_service_orders"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["uploaded_by_id"],
            ["users.id"],
            name=op.f("fk_message_attachments_uploaded_by_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["message_id"],
            ["order_messages.id"],
            name=op.f("fk_message_attachments_message_id_order_messages"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_message_attachments")),
        sa.CheckConstraint("size_bytes > 0", name=op.f("ck_message_attachments_size_positive")),
    )
    op.create_index(
        "ix_message_attachments_message_id",
        "message_attachments",
        ["message_id"],
    )
    op.create_index(
        "ix_message_attachments_status_created_at",
        "message_attachments",
        ["status", "created_at"],
    )
    op.create_index(
        "ix_message_attachments_order_id_uploaded_by_id",
        "message_attachments",
        ["order_id", "uploaded_by_id"],
    )

    op.create_table(
        "order_chat_reads",
        sa.Column("order_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        timestamp("last_read_at"),
        sa.ForeignKeyConstraint(
            ["order_id"],
            ["service_orders.id"],
            name=op.f("fk_order_chat_reads_order_id_service_orders"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_order_chat_reads_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("order_id", "user_id", name=op.f("pk_order_chat_reads")),
    )

    op.drop_constraint(op.f(NOTIFICATION_TYPE_CONSTRAINT), "notifications", type_="check")
    op.create_check_constraint(
        op.f(NOTIFICATION_TYPE_CONSTRAINT),
        "notifications",
        notification_type_check(NOTIFICATION_TYPES),
    )


def downgrade() -> None:
    op.execute(sa.text("DELETE FROM notifications WHERE type = 'ORDER_MESSAGE'"))
    op.drop_constraint(op.f(NOTIFICATION_TYPE_CONSTRAINT), "notifications", type_="check")
    op.create_check_constraint(
        op.f(NOTIFICATION_TYPE_CONSTRAINT),
        "notifications",
        notification_type_check(PREVIOUS_NOTIFICATION_TYPES),
    )
    op.drop_table("order_chat_reads")
    op.drop_index(
        "ix_message_attachments_order_id_uploaded_by_id",
        table_name="message_attachments",
    )
    op.drop_index("ix_message_attachments_status_created_at", table_name="message_attachments")
    op.drop_index("ix_message_attachments_message_id", table_name="message_attachments")
    op.drop_table("message_attachments")
    op.drop_index("ix_order_messages_order_id_created_at", table_name="order_messages")
    op.drop_table("order_messages")
