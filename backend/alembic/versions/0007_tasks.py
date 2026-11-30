"""Tareas de vigilancia y sus ejecuciones diarias.

Crea el módulo de «Gestión de Tareas de Vigilancia»:

* ``tasks``: definición de la tarea (empresa, guardia responsable opcional,
  tipo, programación recurrente por días ISO o puntual por fecha y hora límite).
* ``task_executions``: una fila por tarea y día, con su estado
  (``PENDING`` / ``COMPLETED`` / ``NOT_COMPLETED``), la marca de completado y
  la corrección del supervisor con su nota.

Revision ID: 0007_tasks
Revises: 0006_nullable_checkpoint_fields
Create Date: 2026-11-30
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007_tasks"
down_revision: str | None = "0006_nullable_checkpoint_fields"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TASK_TYPE = sa.Enum("MANUAL", "ROUTINE", name="task_type")
TASK_EXECUTION_STATUS = sa.Enum(
    "PENDING",
    "COMPLETED",
    "NOT_COMPLETED",
    name="task_execution_status",
)


def upgrade() -> None:
    """Crea ``tasks`` y ``task_executions`` con sus índices."""
    op.create_table(
        "tasks",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("company_id", sa.Integer(), nullable=False),
        sa.Column("guard_id", sa.Integer(), nullable=True),
        sa.Column("title", sa.String(length=150), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("task_type", TASK_TYPE, server_default="MANUAL", nullable=False),
        sa.Column("is_recurring", sa.Boolean(), server_default="1", nullable=False),
        sa.Column("days_of_week", sa.String(length=20), nullable=True),
        sa.Column("specific_date", sa.Date(), nullable=True),
        sa.Column("due_time", sa.Time(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default="1", nullable=False),
        sa.Column("created_by_id", sa.Integer(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["company_id"],
            ["companies.id"],
            name="fk_tasks_company_id_companies",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["guard_id"],
            ["users.id"],
            name="fk_tasks_guard_id_users",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["created_by_id"],
            ["users.id"],
            name="fk_tasks_created_by_id_users",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_tasks"),
    )
    op.create_index("ix_tasks_company_id", "tasks", ["company_id"], unique=False)
    op.create_index("ix_tasks_guard_id", "tasks", ["guard_id"], unique=False)
    op.create_index("ix_tasks_specific_date", "tasks", ["specific_date"], unique=False)
    op.create_index("ix_tasks_is_active", "tasks", ["is_active"], unique=False)

    op.create_table(
        "task_executions",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("task_id", sa.Integer(), nullable=False),
        sa.Column("execution_date", sa.Date(), nullable=False),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "status",
            TASK_EXECUTION_STATUS,
            server_default="PENDING",
            nullable=False,
        ),
        sa.Column("completed_by_id", sa.Integer(), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("modified_by_id", sa.Integer(), nullable=True),
        sa.Column("modified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("supervisor_note", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["task_id"],
            ["tasks.id"],
            name="fk_task_executions_task_id_tasks",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["completed_by_id"],
            ["users.id"],
            name="fk_task_executions_completed_by_id_users",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["modified_by_id"],
            ["users.id"],
            name="fk_task_executions_modified_by_id_users",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_task_executions"),
        sa.UniqueConstraint(
            "task_id",
            "execution_date",
            name="uq_task_executions_task_date",
        ),
    )
    op.create_index(
        "ix_task_executions_task_id",
        "task_executions",
        ["task_id"],
        unique=False,
    )
    op.create_index(
        "ix_task_executions_execution_date",
        "task_executions",
        ["execution_date"],
        unique=False,
    )
    op.create_index(
        "ix_task_executions_due_at",
        "task_executions",
        ["due_at"],
        unique=False,
    )
    op.create_index(
        "ix_task_executions_status",
        "task_executions",
        ["status"],
        unique=False,
    )


def downgrade() -> None:
    """Elimina el módulo de tareas (se pierde el histórico de ejecuciones)."""
    op.drop_index("ix_task_executions_status", table_name="task_executions")
    op.drop_index("ix_task_executions_due_at", table_name="task_executions")
    op.drop_index("ix_task_executions_execution_date", table_name="task_executions")
    op.drop_index("ix_task_executions_task_id", table_name="task_executions")
    op.drop_table("task_executions")
    op.drop_index("ix_tasks_is_active", table_name="tasks")
    op.drop_index("ix_tasks_specific_date", table_name="tasks")
    op.drop_index("ix_tasks_guard_id", table_name="tasks")
    op.drop_index("ix_tasks_company_id", table_name="tasks")
    op.drop_table("tasks")

