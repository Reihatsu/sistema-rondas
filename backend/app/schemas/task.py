"""Esquemas Pydantic de las Tareas de Vigilancia.

Los días de la semana viajan como lista de enteros ISO (1 = lunes … 7 =
domingo) en las peticiones, pero la base de datos los guarda como texto
``"1,3,5"``. :func:`normalize_task_days` acepta ambos formatos para que el
mismo esquema sirva de entrada (JSON) y de salida (ORM).
"""

from __future__ import annotations

from datetime import date, datetime, time

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import TaskExecutionStatus, TaskType
from app.schemas.company import CompanySummary
from app.schemas.user import UserSummary

#: Días ISO válidos (1 = lunes … 7 = domingo).
VALID_WEEKDAYS = range(1, 8)


def normalize_task_days(value: object) -> list[int] | None:
    """Normaliza ``days_of_week`` a una lista ordenada de días ISO.

    Acepta ``None``/cadena vacía, cadenas separadas por comas (formato de la
    base de datos) y listas de enteros o de cadenas (formato JSON).
    """
    if value is None or value == "":
        return None

    raw_items: list[object]
    if isinstance(value, str):
        raw_items = [part.strip() for part in value.split(",") if part.strip()]
    elif isinstance(value, (list, tuple, set)):
        raw_items = list(value)
    else:
        raise ValueError("Los días de la semana deben ser una lista del 1 al 7")

    days: list[int] = []
    for item in raw_items:
        try:
            day_number = int(str(item).strip())
        except (TypeError, ValueError):
            raise ValueError(
                "Los días de la semana deben ser números del 1 (lunes) al 7 (domingo)"
            ) from None
        if day_number not in VALID_WEEKDAYS:
            raise ValueError(
                "Los días de la semana deben estar entre 1 (lunes) y 7 (domingo)"
            )
        if day_number not in days:
            days.append(day_number)

    return sorted(days) or None


class TaskBase(BaseModel):
    """Campos comunes de una tarea de vigilancia."""

    model_config = ConfigDict(str_strip_whitespace=True)

    company_id: int = Field(gt=0)
    guard_id: int | None = Field(
        default=None,
        gt=0,
        description="Guardia responsable; vacío = cualquier guardia de la empresa",
    )
    title: str = Field(min_length=3, max_length=150)
    description: str | None = Field(default=None, max_length=2000)
    task_type: TaskType = Field(default=TaskType.MANUAL)
    is_recurring: bool = True
    days_of_week: list[int] | None = Field(
        default=None,
        description="Días ISO (1 = lunes … 7 = domingo) para tareas recurrentes",
    )
    specific_date: date | None = Field(
        default=None,
        description="Fecha única para tareas puntuales",
    )
    due_time: time | None = Field(
        default=None,
        description="Hora límite (UTC); vacío = final del día",
    )
    is_active: bool = True

    @field_validator("days_of_week", mode="before")
    @classmethod
    def _validate_days(cls, value: object) -> list[int] | None:
        return normalize_task_days(value)

    @model_validator(mode="after")
    def _validate_schedule(self) -> "TaskBase":
        if self.is_recurring:
            if not self.days_of_week:
                raise ValueError(
                    "Una tarea recurrente debe indicar al menos un día de la semana"
                )
            if self.specific_date is not None:
                raise ValueError("Una tarea recurrente no puede tener fecha específica")
        else:
            if self.specific_date is None:
                raise ValueError("Una tarea puntual debe indicar una fecha específica")
            if self.days_of_week:
                raise ValueError(
                    "Una tarea puntual no puede tener días de la semana"
                )
        return self


class TaskCreate(TaskBase):
    """Payload para crear una tarea (ADMIN o SUPERVISOR)."""


class TaskUpdate(BaseModel):
    """Payload para actualizar parcialmente una tarea.

    La coherencia de la programación se valida en el endpoint combinando estos
    campos con los valores actuales de la tarea, porque un ``PATCH`` puede
    enviar solo una parte del calendario.
    """

    model_config = ConfigDict(str_strip_whitespace=True)

    company_id: int | None = Field(default=None, gt=0)
    guard_id: int | None = Field(default=None, gt=0)
    title: str | None = Field(default=None, min_length=3, max_length=150)
    description: str | None = Field(default=None, max_length=2000)
    task_type: TaskType | None = None
    is_recurring: bool | None = None
    days_of_week: list[int] | None = None
    specific_date: date | None = None
    due_time: time | None = None
    is_active: bool | None = None

    @field_validator("days_of_week", mode="before")
    @classmethod
    def _validate_days(cls, value: object) -> list[int] | None:
        return normalize_task_days(value)


class TaskRead(TaskBase):
    """Representación completa de una tarea con sus relaciones básicas."""

    model_config = ConfigDict(from_attributes=True, str_strip_whitespace=True)

    id: int
    created_by_id: int | None = None
    created_at: datetime
    updated_at: datetime
    company: CompanySummary | None = None
    guard: UserSummary | None = None
    created_by: UserSummary | None = None


class TaskExecutionRead(BaseModel):
    """Ejecución diaria de una tarea, con la tarea y los usuarios implicados."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    task_id: int
    execution_date: date
    due_at: datetime
    status: TaskExecutionStatus
    completed_by_id: int | None = None
    completed_at: datetime | None = None
    modified_by_id: int | None = None
    modified_at: datetime | None = None
    supervisor_note: str | None = None
    created_at: datetime
    completed_by: UserSummary | None = None
    modified_by: UserSummary | None = None
    task: TaskRead


class TaskExecutionUpdate(BaseModel):
    """Corrección de una ejecución por parte de un supervisor o administrador.

    ``supervisor_note`` es obligatoria cuando la ejecución estaba marcada como
    ``NOT_COMPLETED`` o cuando se marca manualmente como no completada.
    """

    model_config = ConfigDict(str_strip_whitespace=True)

    status: TaskExecutionStatus
    supervisor_note: str | None = Field(default=None, max_length=2000)

