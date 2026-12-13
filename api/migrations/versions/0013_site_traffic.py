"""tráfego do site: só totais por dia (páginas vistas e visitas), sem IP nem dado por visitante

Revision ID: 0013
Revises: 0012
"""
from alembic import op

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE site_traffic (
          day       date    PRIMARY KEY,
          pageviews integer NOT NULL DEFAULT 0,
          visits    integer NOT NULL DEFAULT 0
        )
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE site_traffic")
