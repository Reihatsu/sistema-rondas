"""Tareas de Vigilancia: programación, seguimiento diario y correcciones.

Reglas por rol (ver :mod:`app.models.enums`):

* ``ADMIN``: gestiona y supervisa las tareas de cualquier empresa.
* ``SUPERVISOR``: gestiona y supervisa las tareas de sus empresas asignadas.
* ``COMPANY_USER``: solo consulta (lectura) las tareas de sus empresas.
* ``GUARD``: consulta el parte del día y completa las tareas de sus empresas
  asignadas a él o sin guardia concreto. No crea, edita ni corrige.

Flujo diario:

1. ``GET /tasks/daily`` genera las ejecuciones que falten para la fecha
   consultada, marca como ``NOT_COMPLETED`` las que vencieron y devuelve el
   parte ordenado por hora límite.
2. ``POST /tasks/executions/{id}/complete`` permite al guardia completar una
   ejecución ``PENDING``. Una vez vencida o completada ya no puede cambiarla.
3. ``PATCH /tasks/executions/{id}`` permite a supervisión corregir el estado;
   si la ejecución estaba ``NOT_COMPLETED`` la nota es obligatoria.
"""

from __future__ import annotations

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.deps import (
    DbSession,
    SupervisorOrAdminUser,
    ensure_company_access,
    require_roles,
    user_company_ids,
)
from app.core import timeutils
from app.crud import company as crud_company
from app.crud import task as crud_task
from app.crud import user as crud_user
from app.models import Task, TaskExecution, TaskExecutionStatus, User, UserRole
from app.schemas.common import Message, Paginated
from app.schemas.task import (
    TaskCreate,
    TaskExecutionRead,
    TaskExecutionUpdate,
    TaskRead,
    TaskUpdate,
)

router = APIRouter(prefix="/tasks", tags=["Tareas de Vigilancia"])

TaskViewer = Annotated[
    User,
    Depends(
        require_roles(
            UserRole.ADMIN,
            UserRole.SUPERVISOR,
            UserRole.COMPANY_USER,
            UserRole.GUARD,
        )
    ),
]
"""Roles que pueden consultar el listado y el parte diario."""

TaskCompleter = Annotated[
    User,
    Depends(require_roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.GUARD)),
]
"""Roles que pueden completar una tarea (COMPANY_USER queda fuera)."""


def _visible_company_ids(user: User) -> list[int] | None:
    """Empresas visibles para el usuario; ``None`` = ADMIN (sin restricción)."""
    if user.role is UserRole.ADMIN:
        return None
    return user_company_ids(user)


def _get_task_or_404(db: DbSession, task_id: int) -> Task:
    task = crud_task.get_task(db, task_id)
    if task is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tarea no encontrada",
        )
    return task


def _get_execution_or_404(db: DbSession, execution_id: int) -> TaskExecution:
    execution = crud_task.get_execution(db, execution_id)
    if execution is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ejecución de tarea no encontrada",
        )
    return execution


def _ensure_task_access(user: User, task: Task) -> None:
    """Valida la empresa y, para guardias, que la tarea sea suya."""
    ensure_company_access(user, task.company_id)
    if user.role is UserRole.GUARD and task.guard_id not in (None, user.id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="La tarea está asignada a otro guardia",
        )


def _ensure_guard_valid(db: DbSession, guard_id: int | None, company_id: int) -> None:
    """Comprueba que el responsable sea un guardia activo de la empresa."""
    if guard_id is None:
        return

    guard = crud_user.get_user(db, guard_id)
    if guard is None or guard.role is not UserRole.GUARD:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="El responsable debe ser un guardia existente",
        )
    if not guard.is_active:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="El guardia indicado está desactivado",
        )
    if company_id not in {company.id for company in guard.companies}:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="El guardia no tiene asignada la empresa de la tarea",
        )


def _validate_schedule(
    is_recurring: bool,
    days_of_week: list[int] | None,
    specific_date: date | None,
) -> None:
    """Valida la programación combinada (necesario en los ``PATCH`` parciales)."""
    if is_recurring:
        if not days_of_week:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Una tarea recurrente debe indicar al menos un día de la semana",
            )
        if specific_date is not None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Una tarea recurrente no puede tener fecha específica",
            )
        return

    if specific_date is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Una tarea puntual debe indicar una fecha específica",
        )
    if days_of_week:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Una tarea puntual no puede tener días de la semana",
        )


@router.get("", response_model=Paginated[TaskRead], summary="Listar tareas")
def list_tasks(
    db: DbSession,
    current_user: TaskViewer,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    search: str | None = Query(None, description="Busca en título y descripción"),
    company_id: int | None = Query(None),
    guard_id: int | None = Query(None),
    is_active: bool | None = Query(None),
) -> Paginated[TaskRead]:
    """ADMIN ve todas; el resto, solo las de sus empresas asignadas."""
    if company_id is not None:
        ensure_company_access(current_user, company_id)

    items, total = crud_task.list_tasks(
        db,
        page=page,
        page_size=page_size,
        search=search,
        company_id=company_id,
        guard_id=guard_id,
        is_active=is_active,
        allowed_company_ids=_visible_company_ids(current_user),
        visible_to_guard_id=(
            current_user.id if current_user.role is UserRole.GUARD else None
        ),
    )
    return Paginated[TaskRead](
        items=[TaskRead.model_validate(item) for item in items],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.post(
    "",
    response_model=TaskRead,
    status_code=status.HTTP_201_CREATED,
    summary="Crear tarea (ADMIN o SUPERVISOR)",
)
def create_task(
    payload: TaskCreate,
    db: DbSession,
    current_user: SupervisorOrAdminUser,
) -> TaskRead:
    """Crea una tarea recurrente (días de la semana) o puntual (fecha)."""
    company = crud_company.get_company(db, payload.company_id)
    if company is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Empresa no encontrada",
        )
    if not company.is_active:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="La empresa está desactivada",
        )
    ensure_company_access(current_user, company.id)
    _ensure_guard_valid(db, payload.guard_id, company.id)

    task = crud_task.create_task(db, payload, created_by_id=current_user.id)
    return TaskRead.model_validate(task)


@router.get(
    "/daily",
    response_model=list[TaskExecutionRead],
    summary="Parte diario de tareas",
)
def list_daily_tasks(
    db: DbSession,
    current_user: TaskViewer,
    target_date: date | None = Query(
        None,
        alias="date",
        description="Fecha a consultar (por defecto, hoy)",
    ),
    company_id: int | None = Query(None),
    guard_id: int | None = Query(
        None,
        description="Filtra las tareas de un guardia y las no asignadas",
    ),
    execution_status: TaskExecutionStatus | None = Query(None, alias="status"),
) -> list[TaskExecutionRead]:
    """Genera el parte del día, vence las tareas caducadas y lo devuelve.

    Un GUARD siempre ve su propio parte (el filtro ``guard_id`` se ignora).
    """
    if company_id is not None:
        ensure_company_access(current_user, company_id)

    day = target_date or timeutils.utc_now().date()

    crud_task.generate_executions(db, day)
    crud_task.expire_overdue_executions(db)

    visible_guard_id = (
        current_user.id if current_user.role is UserRole.GUARD else guard_id
    )
    items = crud_task.list_executions(
        db,
        execution_date=day,
        company_id=company_id,
        guard_id=visible_guard_id,
        execution_status=execution_status,
        allowed_company_ids=_visible_company_ids(current_user),
    )
    return [TaskExecutionRead.model_validate(item) for item in items]



@router.post(
    "/executions/{execution_id}/complete",
    response_model=TaskExecutionRead,
    summary="Completar ejecución (GUARD)",
)
def complete_task_execution(
    execution_id: int,
    db: DbSession,
    current_user: TaskCompleter,
) -> TaskExecutionRead:
    """Marca como completada una tarea pendiente antes de su hora límite."""
    execution = _get_execution_or_404(db, execution_id)
    _ensure_task_access(current_user, execution.task)

    now = timeutils.utc_now()
    due_at = timeutils.ensure_utc(execution.due_at) or now
    if execution.status is TaskExecutionStatus.PENDING and due_at < now:
        # El barrido deja constancia del vencimiento antes de rechazar la acción.
        crud_task.expire_overdue_executions(db)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="La tarea venció y quedó marcada como no completada",
        )

    if execution.status is TaskExecutionStatus.COMPLETED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="La tarea ya fue completada",
        )
    if execution.status is TaskExecutionStatus.NOT_COMPLETED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "La tarea venció y está bloqueada; "
                "solo un supervisor puede corregirla"
            ),
        )

    execution = crud_task.complete_execution(db, execution, user_id=current_user.id)
    return TaskExecutionRead.model_validate(execution)


@router.patch(
    "/executions/{execution_id}",
    response_model=TaskExecutionRead,
    summary="Corregir ejecución (ADMIN o SUPERVISOR)",
)
def update_task_execution(
    execution_id: int,
    payload: TaskExecutionUpdate,
    db: DbSession,
    current_user: SupervisorOrAdminUser,
) -> TaskExecutionRead:
    """Corrige el estado de una ejecución dejando traza del supervisor.

    Si la ejecución estaba ``NOT_COMPLETED`` (o se marca como tal), la nota de
    supervisión es obligatoria.
    """
    execution = _get_execution_or_404(db, execution_id)
    _ensure_task_access(current_user, execution.task)

    note = (payload.supervisor_note or "").strip() or None
    if execution.status is TaskExecutionStatus.NOT_COMPLETED and note is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                "Debe indicar una nota de supervisión "
                "para corregir una tarea no completada"
            ),
        )
    if payload.status is TaskExecutionStatus.NOT_COMPLETED and note is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                "Debe indicar una nota de supervisión "
                "al marcar una tarea como no completada"
            ),
        )

    execution = crud_task.set_execution_status(
        db,
        execution,
        status=payload.status,
        user_id=current_user.id,
        note=note,
    )
    return TaskExecutionRead.model_validate(execution)



@router.get("/{task_id}", response_model=TaskRead, summary="Detalle de una tarea")
def get_task(
    task_id: int,
    db: DbSession,
    current_user: TaskViewer,
) -> TaskRead:
    """Devuelve una tarea con su programación y su guardia responsable."""
    task = _get_task_or_404(db, task_id)
    _ensure_task_access(current_user, task)
    return TaskRead.model_validate(task)


@router.patch(
    "/{task_id}",
    response_model=TaskRead,
    summary="Editar tarea (ADMIN o SUPERVISOR)",
)
def update_task(
    task_id: int,
    payload: TaskUpdate,
    db: DbSession,
    current_user: SupervisorOrAdminUser,
) -> TaskRead:
    """Edita la programación o los datos de una tarea.

    No se puede mover una tarea de empresa si ya tiene ejecuciones: el
    histórico quedaría asociado a la empresa equivocada.
    """
    task = _get_task_or_404(db, task_id)
    ensure_company_access(current_user, task.company_id)

    data = payload.model_dump(exclude_unset=True)
    target_company_id = data.get("company_id", task.company_id)
    if target_company_id != task.company_id:
        company = crud_company.get_company(db, target_company_id)
        if company is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Empresa no encontrada",
            )
        if not company.is_active:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="La empresa está desactivada",
            )
        ensure_company_access(current_user, company.id)
        if crud_task.task_has_executions(db, task.id):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    "No se puede cambiar la empresa de una tarea "
                    "con ejecuciones registradas"
                ),
            )

    _ensure_guard_valid(
        db,
        data.get("guard_id", task.guard_id),
        target_company_id,
    )
    _validate_schedule(
        data.get("is_recurring", task.is_recurring),
        data.get("days_of_week", task.weekday_numbers),
        data.get("specific_date", task.specific_date),
    )

    task = crud_task.update_task(db, task, payload)
    return TaskRead.model_validate(task)


@router.delete(
    "/{task_id}",
    response_model=Message,
    summary="Desactivar tarea (ADMIN o SUPERVISOR)",
)
def deactivate_task(
    task_id: int,
    db: DbSession,
    current_user: SupervisorOrAdminUser,
) -> Message:
    """Baja lógica: deja de generar ejecuciones y conserva el histórico."""
    task = _get_task_or_404(db, task_id)
    ensure_company_access(current_user, task.company_id)
    crud_task.deactivate_task(db, task)
    return Message(detail="Tarea desactivada correctamente")

