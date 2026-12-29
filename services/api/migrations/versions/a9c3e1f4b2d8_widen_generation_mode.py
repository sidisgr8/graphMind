"""widen_generation_mode

Revision ID: a9c3e1f4b2d8
Revises: 4f5f21ae9d30
Create Date: 2026-12-29 19:05:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a9c3e1f4b2d8"
down_revision: str | None = "4f5f21ae9d30"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("chat_messages") as batch_op:
        batch_op.alter_column(
            "generation_mode",
            existing_type=sa.String(length=32),
            type_=sa.String(length=80),
            existing_nullable=True,
        )


def downgrade() -> None:
    with op.batch_alter_table("chat_messages") as batch_op:
        batch_op.alter_column(
            "generation_mode",
            existing_type=sa.String(length=80),
            type_=sa.String(length=32),
            existing_nullable=True,
        )
