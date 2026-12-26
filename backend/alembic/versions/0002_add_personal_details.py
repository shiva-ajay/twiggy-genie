"""add name, phone, gender and avatar to profiles

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-26 22:30:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: str | Sequence[str] | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # All four may be empty, so the profiles we already have stay valid.
    for name in ("name", "phone", "gender", "avatar"):
        op.add_column("profiles", sa.Column(name, sa.Text(), nullable=True))
    op.create_check_constraint(
        op.f("ck_profiles_gender_valid"), "profiles", "gender IN ('female', 'male')"
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_profiles_gender_valid"), "profiles")
    for name in ("avatar", "gender", "phone", "name"):
        op.drop_column("profiles", name)
