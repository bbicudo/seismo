"""visitantes únicos por dia e por mês (só o total) e registro dos relatórios mensais enviados

Revision ID: 0014
Revises: 0013
"""
from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE site_traffic ADD COLUMN uniques integer NOT NULL DEFAULT 0")
    op.execute(
        """
        CREATE TABLE site_traffic_monthly (
          month   date    PRIMARY KEY,          -- primeiro dia do mês (UTC)
          uniques integer NOT NULL DEFAULT 0
        )
        """
    )
    op.execute(
        """
        CREATE TABLE traffic_reports (
          month      date        PRIMARY KEY,   -- mês do relatório (primeiro dia)
          sent_at    timestamptz,
          recipients text        NOT NULL DEFAULT '',
          attempts   integer     NOT NULL DEFAULT 0,
          error      text
        )
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE traffic_reports")
    op.execute("DROP TABLE site_traffic_monthly")
    op.execute("ALTER TABLE site_traffic DROP COLUMN uniques")
