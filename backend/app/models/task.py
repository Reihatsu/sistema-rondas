"""Modelos de Tareas de Vigilancia y de sus ejecuciones diarias.

Una :class:`Task` describe un trabajo que debe realizarse en una empresa
(«Revisar el perímetro», «Comprobar cámaras del sótano»…) y define su
programación:

* tarea **recurrente** (``is_recurring=True``): se repite los días ISO
  indicados en ``days_of_week`` (1 = lunes … 7 = domingo);
* tarea **puntual** (``is_recurring=False``): se realiza únicamente en
  ``specific_date``.

Cada día en que la tarea aplica se materializa una :class:`TaskExecution` con
su hora límite (``due_at``). El guardia la completa antes de esa hora; si no lo
hace, el sistema la marca como ``NOT_COMPLETED`` y queda bloqueada hasta que un
supervisor la corrija dejando una nota.

Las fechas y horas de la programación se interpretan en UTC (igual que el resto
de marcas de tiempo del sistema), por lo que ``due_at`` es directamente
comparable con ``timeutils.utc_now()`` sin conversiones adicionales.
"""

from __future__ import annotations

from datetime import date, datetime, time, timezone

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    String,
    Text,
    Time,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base
from app.models.enums import (
    TaskExecutionStatus,
    TaskType,
    task_execution_status_type,
    task_type_type,
)

#: Hora límite por defecto cuando la tarea no define ``due_time``: el final del
#: día para que el sistema pueda vencerla automáticamente.
END_OF_DAY = time(23, 59, 59)


class Task(Base):
    """Tarea de vigilancia programada dentro de una empresa."""

    __tablename__ = "tasks"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    company_id: Mapped[int] = mapped_column(
        ForeignKey("companies.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    #: Guardia responsable. ``None`` = cualquier guardia de la empresa puede
    #: realizarla.
    guard_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    title: Mapped[str] = mapped_column(String(150), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    task_type: Mapped[TaskType] = mapped_column(
        task_type_type,
        nullable=False,
        default=TaskType.MANUAL,
        server_default=TaskType.MANUAL.value,
    )
    is_recurring: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="1",
    )
    #: Días ISO (1 = lunes … 7 = domingo) separados por comas, por ejemplo
    #: ``"1,3,5"``. Solo se usa cuando ``is_recurring`` es ``True``.
    days_of_week: Mapped[str | None] = mapped_column(String(20), nullable=True)
    #: Fecha única de ejecución. Solo se usa cuando ``is_recurring`` es
    #: ``False``.
    specific_date: Mapped[date | None] = mapped_column(
        Date,
        nullable=True,
        index=True,
    )
    #: Hora límite (UTC) del día en que debe estar completada.
    due_time: Mapped[time | None] = mapped_column(Time, nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="1",
        index=True,
    )
    created_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    company: Mapped["Company"] = relationship("Company")
    guard: Mapped["User | None"] = relationship("User", foreign_keys=[guard_id])
    created_by: Mapped["User | None"] = relationship(
        "User",
        foreign_keys=[created_by_id],
    )
    executions: Mapped[list["TaskExecution"]] = relationship(
        "TaskExecution",
        back_populates="task",
        cascade="all, delete-orphan",
        order_by="TaskExecution.due_at",
    )

    @property
    def weekday_numbers(self) -> list[int]:
        """Días ISO configurados (1 = lunes … 7 = domingo), sin duplicados."""
        if not self.days_of_week:
            return []

        days: list[int] = []
        for part in self.days_of_week.split(","):
            cleaned = part.strip()
            if cleaned.isdigit() and 1 <= int(cleaned) <= 7:
                day_number = int(cleaned)
                if day_number not in days:
                    days.append(day_number)
        return days

    def applies_on(self, target_date: date) -> bool:
        """Indica si la tarea debe realizarse en ``target_date``."""
        if not self.is_active:
            return False
        if self.is_recurring:
            return target_date.isoweekday() in self.weekday_numbers
        return self.specific_date == target_date

    def due_at_for(self, target_date: date) -> datetime:
        """Instante límite (UTC) de la tarea en la fecha indicada."""
        return datetime.combine(
            target_date,
            self.due_time or END_OF_DAY,
            tzinfo=timezone.utc,
        )


class TaskExecution(Base):
    """Ejecución de una tarea en un día concreto."""

    __tablename__ = "task_executions"
    __table_args__ = (
        UniqueConstraint(
            "task_id",
            "execution_date",
            name="uq_task_executions_task_date",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    task_id: Mapped[int] = mapped_column(
        ForeignKey("tasks.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    execution_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    due_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        index=True,
    )
    status: Mapped[TaskExecutionStatus] = mapped_column(
        task_execution_status_type,
        nullable=False,
        default=TaskExecutionStatus.PENDING,
        server_default=TaskExecutionStatus.PENDING.value,
        index=True,
    )
    completed_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    modified_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    modified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    #: Justificación obligatoria cuando un supervisor corrige una ejecución
    #: marcada como no completada.
    supervisor_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    task: Mapped["Task"] = relationship("Task", back_populates="executions")
    completed_by: Mapped["User | None"] = relationship(
        "User",
        foreign_keys=[completed_by_id],
    )
    modified_by: Mapped["User | None"] = relationship(
        "User",
        foreign_keys=[modified_by_id],
    )


# Importaciones al final para evitar ciclos de importación entre modelos.
from app.models.company import Company  # noqa: E402,F401
from app.models.user import User  # noqa: E402,F401

