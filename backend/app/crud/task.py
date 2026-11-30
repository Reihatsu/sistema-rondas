"""Operaciones de base de datos para Tareas de Vigilancia.

Las ejecuciones diarias no las crea el usuario: :func:`generate_executions`
materializa, para una fecha concreta, una fila por cada tarea activa que aplica
ese día (según sus días de la semana o su fecha puntual). Así el seguimiento es
idempotente: consultar dos veces el mismo día no duplica registros.

:func:`expire_overdue_executions` es el "barrido" del sistema: convierte en
``NOT_COMPLETED`` las ejecuciones pendientes cuya hora límite ya pasó. Se llama
antes de listar el día, de modo que el estado mostrado siempre es coherente.
"""

from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session, joinedload

from app.core import timeutils
from app.models import Task, TaskExecution, TaskExecutionStatus
from app.schemas.task import TaskCreate, TaskUpdate

#: Relaciones que necesita ``TaskRead`` para serializar la respuesta.
TASK_LOAD_OPTIONS = (
    joinedload(Task.company),
    joinedload(Task.guard),
    joinedload(Task.created_by),
)

#: Relaciones que necesita ``TaskExecutionRead`` (incluye la tarea completa).
EXECUTION_LOAD_OPTIONS = (
    joinedload(TaskExecution.task).joinedload(Task.company),
    joinedload(TaskExecution.task).joinedload(Task.guard),
    joinedload(TaskExecution.task).joinedload(Task.created_by),
    joinedload(TaskExecution.completed_by),
    joinedload(TaskExecution.modified_by),
)


def days_to_csv(days: list[int] | None) -> str | None:
    """Serializa los días ISO en el formato almacenado (``"1,3,5"``)."""
    if not days:
        return None
    return ",".join(str(day) for day in sorted(set(days)))


def get_task(db: Session, task_id: int) -> Task | None:
    """Devuelve una tarea por ID con empresa, guardia y autor cargados."""
    return db.scalar(
        select(Task).options(*TASK_LOAD_OPTIONS).where(Task.id == task_id)
    )


def list_tasks(
    db: Session,
    *,
    page: int,
    page_size: int,
    search: str | None = None,
    company_id: int | None = None,
    guard_id: int | None = None,
    is_active: bool | None = None,
    allowed_company_ids: list[int] | None = None,
    visible_to_guard_id: int | None = None,
) -> tuple[list[Task], int]:
    """Lista tareas paginadas con filtros y alcance por rol.

    Args:
        allowed_company_ids: Si no es ``None``, restringe el resultado a esas
            empresas (supervisores, usuarios de empresa y guardias).
        visible_to_guard_id: Para guardias, incluye solo las tareas asignadas a
            él o sin guardia concreto.
    """
    filters = []
    if search:
        term = f"%{search}%"
        filters.append(or_(Task.title.ilike(term), Task.description.ilike(term)))
    if company_id is not None:
        filters.append(Task.company_id == company_id)
    if guard_id is not None:
        filters.append(Task.guard_id == guard_id)
    if is_active is not None:
        filters.append(Task.is_active.is_(is_active))
    if allowed_company_ids is not None:
        filters.append(Task.company_id.in_(allowed_company_ids))
    if visible_to_guard_id is not None:
        filters.append(
            or_(
                Task.guard_id.is_(None),
                Task.guard_id == visible_to_guard_id,
            )
        )

    base = select(Task).where(*filters)
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    items = list(
        db.scalars(
            base.options(*TASK_LOAD_OPTIONS)
            .order_by(Task.company_id, Task.title, Task.id)
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    )
    return items, total


def create_task(
    db: Session,
    payload: TaskCreate,
    *,
    created_by_id: int | None,
) -> Task:
    """Crea una tarea. Los días ISO se guardan como texto separado por comas."""
    task = Task(
        company_id=payload.company_id,
        guard_id=payload.guard_id,
        title=payload.title,
        description=payload.description,
        task_type=payload.task_type,
        is_recurring=payload.is_recurring,
        days_of_week=days_to_csv(payload.days_of_week),
        specific_date=payload.specific_date,
        due_time=payload.due_time,
        is_active=payload.is_active,
        created_by_id=created_by_id,
    )
    db.add(task)
    db.commit()
    return get_task(db, task.id) or task


def update_task(db: Session, task: Task, payload: TaskUpdate) -> Task:
    """Actualiza únicamente los campos enviados en el ``PATCH``."""
    data = payload.model_dump(exclude_unset=True)
    if "days_of_week" in data:
        data["days_of_week"] = days_to_csv(data["days_of_week"])
    for field, value in data.items():
        setattr(task, field, value)
    db.add(task)
    db.commit()
    return get_task(db, task.id) or task


def deactivate_task(db: Session, task: Task) -> Task:
    """Baja lógica: conserva la tarea y su histórico de ejecuciones."""
    task.is_active = False
    db.add(task)
    db.commit()
    return get_task(db, task.id) or task


def task_has_executions(db: Session, task_id: int) -> bool:
    """Indica si la tarea ya generó ejecuciones (histórico inmutable)."""
    return (
        db.scalar(
            select(func.count())
            .select_from(TaskExecution)
            .where(TaskExecution.task_id == task_id)
        )
        or 0
    ) > 0


def get_execution(db: Session, execution_id: int) -> TaskExecution | None:
    """Devuelve una ejecución por ID con la tarea y los usuarios cargados."""
    return db.scalar(
        select(TaskExecution)
        .options(*EXECUTION_LOAD_OPTIONS)
        .where(TaskExecution.id == execution_id)
    )


def list_executions(
    db: Session,
    *,
    execution_date: date,
    company_id: int | None = None,
    guard_id: int | None = None,
    execution_status: TaskExecutionStatus | None = None,
    allowed_company_ids: list[int] | None = None,
) -> list[TaskExecution]:
    """Lista las ejecuciones de un día ordenadas por hora límite.

    Args:
        guard_id: Si se indica, incluye las tareas asignadas a ese guardia y
            las que no tienen guardia concreto (cualquiera puede hacerlas).
    """
    filters = [TaskExecution.execution_date == execution_date]
    if company_id is not None:
        filters.append(Task.company_id == company_id)
    if guard_id is not None:
        filters.append(or_(Task.guard_id.is_(None), Task.guard_id == guard_id))
    if execution_status is not None:
        filters.append(TaskExecution.status == execution_status)
    if allowed_company_ids is not None:
        filters.append(Task.company_id.in_(allowed_company_ids))

    return list(
        db.scalars(
            select(TaskExecution)
            .join(TaskExecution.task)
            .options(*EXECUTION_LOAD_OPTIONS)
            .where(*filters)
            .order_by(TaskExecution.due_at.asc(), TaskExecution.id.asc())
        )
    )


def generate_executions(db: Session, target_date: date) -> int:
    """Crea las ejecuciones que falten para ``target_date``.

    Es idempotente: la restricción única ``(task_id, execution_date)`` y la
    comprobación previa impiden duplicados si dos usuarios abren el día a la
    vez.

    Returns:
        Cantidad de ejecuciones creadas.
    """
    tasks = list(db.scalars(select(Task).where(Task.is_active.is_(True))))
    existing_task_ids = set(
        db.scalars(
            select(TaskExecution.task_id).where(
                TaskExecution.execution_date == target_date
            )
        )
    )

    created = 0
    for task in tasks:
        if task.id in existing_task_ids or not task.applies_on(target_date):
            continue
        db.add(
            TaskExecution(
                task_id=task.id,
                execution_date=target_date,
                due_at=task.due_at_for(target_date),
                status=TaskExecutionStatus.PENDING,
            )
        )
        created += 1

    if created:
        db.commit()
    return created


def expire_overdue_executions(
    db: Session,
    *,
    now: datetime | None = None,
) -> int:
    """Marca como ``NOT_COMPLETED`` las pendientes cuya hora límite pasó.

    La acción es del sistema: se registra ``modified_at`` pero no
    ``modified_by_id`` (no hay usuario detrás).

    Returns:
        Cantidad de ejecuciones vencidas en esta pasada.
    """
    moment = timeutils.ensure_utc(now) or timeutils.utc_now()
    result = db.execute(
        update(TaskExecution)
        .where(
            TaskExecution.status == TaskExecutionStatus.PENDING,
            TaskExecution.due_at < moment,
        )
        .values(status=TaskExecutionStatus.NOT_COMPLETED, modified_at=moment)
    )
    if result.rowcount:
        db.commit()
    return result.rowcount or 0


def complete_execution(
    db: Session,
    execution: TaskExecution,
    *,
    user_id: int,
    now: datetime | None = None,
) -> TaskExecution:
    """Marca la ejecución como completada por ``user_id``."""
    moment = timeutils.ensure_utc(now) or timeutils.utc_now()
    execution.status = TaskExecutionStatus.COMPLETED
    execution.completed_by_id = user_id
    execution.completed_at = moment
    execution.modified_by_id = user_id
    execution.modified_at = moment
    db.add(execution)
    db.commit()
    # ``expire_on_commit=False`` conserva en el mapa de identidad las relaciones
    # cargadas antes de completar (``completed_by``/``modified_by`` en ``None``);
    # se invalidan para que la recarga con ``joinedload`` devuelva los usuarios.
    db.expire(execution)
    return get_execution(db, execution.id) or execution


def set_execution_status(
    db: Session,
    execution: TaskExecution,
    *,
    status: TaskExecutionStatus,
    user_id: int,
    note: str | None,
    now: datetime | None = None,
) -> TaskExecution:
    """Corrige el estado de una ejecución desde supervisión.

    Al volver a ``PENDING`` se limpia la marca de completado para que el guardia
    pueda realizarla de nuevo; al marcar ``COMPLETED`` se conserva el usuario
    que la hubiera completado antes o se registra el supervisor actual.
    """
    moment = timeutils.ensure_utc(now) or timeutils.utc_now()
    execution.status = status
    execution.modified_by_id = user_id
    execution.modified_at = moment
    if note is not None:
        execution.supervisor_note = note

    if status is TaskExecutionStatus.COMPLETED:
        execution.completed_by_id = execution.completed_by_id or user_id
        execution.completed_at = execution.completed_at or moment
    else:
        execution.completed_by_id = None
        execution.completed_at = None

    db.add(execution)
    db.commit()
    # Igual que en ``complete_execution``: sin esto la respuesta conserva los
    # usuarios que estaban cargados antes de la corrección.
    db.expire(execution)
    return get_execution(db, execution.id) or execution

