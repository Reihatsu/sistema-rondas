"""Datos de demostración (seed) del Sistema de Rondas.

Este módulo centraliza el seed para que pueda ejecutarse de dos formas:

* Manualmente con ``python init_db.py`` (CLI, desde ``backend/``).
* Automáticamente al arrancar la API si la base de datos está vacía
  (ver :func:`app.db.init_db.init_db`), por ejemplo en Render con SQLite.

Todas las funciones son idempotentes: se pueden ejecutar varias veces sin
duplicar registros. Las contraseñas se guardan con bcrypt.

Cuentas creadas (solo para desarrollo/demo)::

    admin@demo.com       admin123      ADMIN
    supervisor@demo.com  super123      SUPERVISOR
    guardia1@demo.com    guardia123    GUARD
    guardia2@demo.com    guardia123    GUARD
    cliente@demo.com     cliente123    COMPANY_USER
"""

from __future__ import annotations

import logging
from collections.abc import Sequence
from datetime import date, datetime, time, timedelta, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models import (
    Checkpoint,
    Company,
    PointType,
    Round,
    RoundLog,
    RoundLogStatus,
    RoundStatus,
    Task,
    TaskExecution,
    TaskExecutionStatus,
    TaskType,
    User,
    UserRole,
)

logger = logging.getLogger(__name__)

#: Empresa de demostración con puntos identificados por código QR.
DEMO_COMPANY: dict[str, Any] = {
    "name": "Empresa Demo S.A.",
    "tax_id": "B12345678",
    "address": "Calle Mayor 10, 28013 Madrid",
    "phone": "+34 910 000 000",
    "point_type": PointType.QR,
    "is_active": True,
}

#: Segunda empresa demo: sus puntos se marcan acercando una etiqueta NFC.
DEMO_NFC_COMPANY: dict[str, Any] = {
    "name": "Empresa NFC Demo S.L.",
    "tax_id": "B87654321",
    "address": "Avenida del Puerto 24, 46011 Valencia",
    "phone": "+34 960 111 222",
    "point_type": PointType.NFC,
    "is_active": True,
}

#: Empresas demo sembradas por el seed.
DEMO_COMPANIES: tuple[dict[str, Any], ...] = (DEMO_COMPANY, DEMO_NFC_COMPANY)

#: Puntos de control demo de la empresa. El código es global y único.
DEMO_CHECKPOINTS: tuple[dict[str, Any], ...] = (
    {
        "name": "Recepción",
        "code": "QR-EMP1-PT01",
        "location_description": (
            "Mostrador de recepción, junto al acceso peatonal principal."
        ),
        "latitude": 40.415462,
        "longitude": -3.709687,
        "geofence_radius_m": 50,
    },
    {
        "name": "Estacionamiento Nivel -1",
        "code": "QR-EMP1-PT02",
        "location_description": (
            "Columna central del nivel -1, frente a la rampa vehicular."
        ),
        "latitude": 40.415100,
        "longitude": -3.710150,
        "geofence_radius_m": 50,
    },
    {
        "name": "Bodega Principal",
        "code": "QR-EMP1-PT03",
        "location_description": (
            "Puerta de acceso a la bodega principal, sector de carga."
        ),
        "latitude": 40.414700,
        "longitude": -3.709500,
        "geofence_radius_m": 50,
    },
)

#: Puntos NFC demo. ``uid_nfc`` es el UID físico de la etiqueta real del
#: cliente; se guarda normalizado (hex en mayúsculas y sin separadores). El
#: texto NDEF de cada etiqueta debe grabarse con el ``code`` del punto
#: (``NFC-EMP2-PT01``, etc.). La numeración de los códigos corresponde a una
#: base recién sembrada, donde esta es la empresa 2.
DEMO_NFC_CHECKPOINTS: tuple[dict[str, Any], ...] = (
    {
        "name": "Portal Marítimo",
        "code": "NFC-EMP2-PT01",
        "uid_nfc": "0439D3A2064F80",
        "location_description": (
            "Torno peatonal del portal marítimo, junto al control de accesos."
        ),
        "latitude": 39.464100,
        "longitude": -0.331500,
        "geofence_radius_m": 50,
    },
    {
        "name": "Muelle de Carga",
        "code": "NFC-EMP2-PT02",
        "uid_nfc": "04B830A2064F80",
        "location_description": (
            "Etiqueta adherida a la columna 4 del muelle de carga, sector norte."
        ),
        "latitude": 39.463400,
        "longitude": -0.330900,
        "geofence_radius_m": 40,
    },
    {
        "name": "Cuarto de Máquinas",
        "code": "NFC-EMP2-PT03",
        "uid_nfc": "0491D8A2064F80",
        "location_description": (
            "Puerta del cuarto de máquinas, nivel sótano del edificio técnico."
        ),
        "latitude": 39.464900,
        "longitude": -0.332100,
        "geofence_radius_m": 30,
    },
)

#: UID ficticios de versiones anteriores del seed. Al volver a sembrar una base
#: existente se reemplazan por las etiquetas reales; un UID configurado por el
#: cliente (distinto de estos) nunca se sobrescribe.
LEGACY_DEMO_NFC_UIDS = frozenset(
    {"04C45D6E7F80A2", "04A23B4C5D6E80", "04B34C5D6E7F91"}
)

#: Usuarios de demostración (contraseñas en texto plano solo para el seed).
DEMO_USERS: tuple[dict[str, Any], ...] = (
    {
        "name": "Administrador Demo",
        "email": "admin@demo.com",
        "password": "admin123",
        "role": UserRole.ADMIN,
    },
    {
        "name": "Supervisora Demo",
        "email": "supervisor@demo.com",
        "password": "super123",
        "role": UserRole.SUPERVISOR,
    },
    {
        "name": "Guardia Uno",
        "email": "guardia1@demo.com",
        "password": "guardia123",
        "role": UserRole.GUARD,
    },
    {
        "name": "Guardia Dos",
        "email": "guardia2@demo.com",
        "password": "guardia123",
        "role": UserRole.GUARD,
    },
    {
        "name": "Cliente Demo",
        "email": "cliente@demo.com",
        "password": "cliente123",
        "role": UserRole.COMPANY_USER,
    },
)

SUPERVISOR_EMAIL = "supervisor@demo.com"
GUARD_EMAILS = ("guardia1@demo.com", "guardia2@demo.com")
COMPANY_USER_EMAIL = "cliente@demo.com"

#: Tareas de vigilancia de demostración.
#: ``days_of_week`` usa días ISO (1 = lunes … 7 = domingo) y ``due_time`` es la
#: hora límite UTC. Las tareas puntuales usan ``specific_date_days`` como
#: desplazamiento en días respecto a la fecha del seed (``0`` = hoy).
DEMO_TASKS: tuple[dict[str, Any], ...] = (
    {
        "company": "qr",
        "guard": "guardia1@demo.com",
        "title": "Ronda perimetral matutina",
        "description": (
            "Recorrido completo del perímetro: accesos, vallas y zonas comunes."
        ),
        "task_type": TaskType.ROUTINE,
        "is_recurring": True,
        "days_of_week": [1, 2, 3, 4, 5, 6],
        "specific_date_days": None,
        "due_time": time(9, 0),
    },
    {
        "company": "qr",
        "guard": "guardia1@demo.com",
        "title": "Revisión de cámaras del sótano",
        "description": (
            "Comprobar grabación y visión nocturna de las cámaras del nivel -1."
        ),
        "task_type": TaskType.ROUTINE,
        "is_recurring": True,
        "days_of_week": [1, 2, 3, 4, 5, 6, 7],
        "specific_date_days": None,
        "due_time": time(13, 0),
    },
    {
        "company": "qr",
        "guard": None,
        "title": "Control de accesos y visitas",
        "description": (
            "Revisar el registro de visitas y las puertas de acceso peatonal."
        ),
        "task_type": TaskType.ROUTINE,
        "is_recurring": True,
        "days_of_week": [1, 2, 3, 4, 5],
        "specific_date_days": None,
        "due_time": time(17, 0),
    },
    {
        "company": "qr",
        "guard": "guardia2@demo.com",
        "title": "Verificación de cierres y puertas",
        "description": (
            "Confirmar que todas las puertas exteriores quedan aseguradas."
        ),
        "task_type": TaskType.ROUTINE,
        "is_recurring": True,
        "days_of_week": [1, 2, 3, 4, 5, 6],
        "specific_date_days": None,
        "due_time": time(21, 0),
    },
    {
        "company": "qr",
        "guard": "guardia1@demo.com",
        "title": "Inspección de extintores",
        "description": (
            "Tarea puntual: revisar precinto, presión y fecha de los extintores."
        ),
        "task_type": TaskType.MANUAL,
        "is_recurring": False,
        "days_of_week": None,
        "specific_date_days": 0,
        "due_time": time(18, 0),
    },
    {
        "company": "nfc",
        "guard": "guardia2@demo.com",
        "title": "Ronda marítima del muelle",
        "description": (
            "Leer las etiquetas NFC del portal, el muelle de carga y el cuarto "
            "de máquinas."
        ),
        "task_type": TaskType.ROUTINE,
        "is_recurring": True,
        "days_of_week": [1, 2, 3, 4, 5, 6, 7],
        "specific_date_days": None,
        "due_time": time(10, 0),
    },
    {
        "company": "nfc",
        "guard": None,
        "title": "Revisión del cuarto de máquinas",
        "description": (
            "Comprobar temperatura, ruidos extraños y cierre de la puerta "
            "técnica."
        ),
        "task_type": TaskType.ROUTINE,
        "is_recurring": True,
        "days_of_week": [1, 2, 3, 4, 5],
        "specific_date_days": None,
        "due_time": time(16, 0),
    },
)

#: Rondas de demostración con sus checkpoints NFC/QR.
#: ``*_minutes_ago`` son relativos al momento del seed y permiten que el
#: cronómetro, las pausas y el historial tengan datos realistas en la app.
DEMO_ROUNDS: tuple[dict[str, Any], ...] = (
    {
        "company": "qr",
        "guard": "guardia1@demo.com",
        "status": RoundStatus.IN_PROGRESS,
        "start_minutes_ago": 8,
        "end_minutes_ago": None,
        "paused_minutes_ago": None,
        "paused_seconds": 0,
        "last_activity_minutes_ago": 3,
        "cancel_reason": None,
        "observations": (
            "Ronda en curso: recorrido de los puntos de control del perímetro. "
            "Permite probar el cronómetro, el escaneo QR y las pausas."
        ),
        "logs": (
            {
                "code": "QR-EMP1-PT01",
                "name": "Recepción",
                "minutes_ago": 6,
                "elapsed_seconds": 120,
            },
        ),
    },
    {
        "company": "qr",
        "guard": "guardia1@demo.com",
        "status": RoundStatus.COMPLETED,
        "start_minutes_ago": 180,
        "end_minutes_ago": 150,
        "paused_minutes_ago": None,
        "paused_seconds": 300,
        "last_activity_minutes_ago": 150,
        "cancel_reason": None,
        "observations": (
            "Ronda completada sin incidencias; todos los checkpoints fueron leídos."
        ),
        "logs": (
            {
                "code": "QR-EMP1-PT01",
                "name": "Recepción",
                "minutes_ago": 174,
                "elapsed_seconds": 300,
            },
            {
                "code": "QR-EMP1-PT02",
                "name": "Estacionamiento Nivel -1",
                "minutes_ago": 166,
                "elapsed_seconds": 780,
            },
            {
                "code": "QR-EMP1-PT03",
                "name": "Bodega Principal",
                "minutes_ago": 156,
                "elapsed_seconds": 1400,
            },
        ),
    },
    {
        "company": "qr",
        "guard": "guardia2@demo.com",
        "status": RoundStatus.PAUSED,
        "start_minutes_ago": 60,
        "end_minutes_ago": None,
        "paused_minutes_ago": 15,
        "paused_seconds": 600,
        "last_activity_minutes_ago": 15,
        "cancel_reason": None,
        "observations": (
            "Ronda pausada por una alerta en el sector B; pendiente de reanudar."
        ),
        "logs": (
            {
                "code": "QR-EMP1-PT01",
                "name": "Recepción",
                "minutes_ago": 55,
                "elapsed_seconds": 240,
            },
            {
                "code": "QR-EMP1-PT02",
                "name": "Estacionamiento Nivel -1",
                "minutes_ago": 32,
                "elapsed_seconds": 1500,
            },
        ),
    },
    {
        "company": "qr",
        "guard": "guardia1@demo.com",
        "status": RoundStatus.CANCELLED,
        "start_minutes_ago": 300,
        "end_minutes_ago": 285,
        "paused_minutes_ago": None,
        "paused_seconds": 0,
        "last_activity_minutes_ago": 285,
        "cancel_reason": "Mantenimiento programado en el edificio",
        "observations": (
            "Ronda cancelada por el cliente debido a un mantenimiento programado."
        ),
        "logs": (),
    },
    {
        "company": "nfc",
        "guard": "guardia2@demo.com",
        "status": RoundStatus.COMPLETED,
        "start_minutes_ago": 95,
        "end_minutes_ago": 80,
        "paused_minutes_ago": None,
        "paused_seconds": 0,
        "last_activity_minutes_ago": 80,
        "cancel_reason": None,
        "observations": (
            "Ronda NFC completada: etiquetas leídas sin conexión y sincronizadas "
            "al recuperar la señal."
        ),
        "logs": (
            {
                "code": "NFC-EMP2-PT01",
                "name": "Portal Marítimo",
                "minutes_ago": 92,
                "elapsed_seconds": 180,
            },
            {
                "code": "NFC-EMP2-PT02",
                "name": "Muelle de Carga",
                "minutes_ago": 87,
                "elapsed_seconds": 480,
            },
            {
                "code": "NFC-EMP2-PT03",
                "name": "Cuarto de Máquinas",
                "minutes_ago": 82,
                "elapsed_seconds": 780,
            },
        ),
    },
)


def _minutes_ago(now: datetime, minutes: int | None) -> datetime | None:
    """Convierte un desplazamiento en minutos a una fecha absoluta UTC."""
    if minutes is None:
        return None
    return now - timedelta(minutes=minutes)


def _seed_company(
    db: Session,
    spec: dict[str, Any] | None = None,
) -> tuple[Company, bool]:
    """Devuelve la empresa demo indicada, creándola si todavía no existe."""
    data = DEMO_COMPANY if spec is None else spec
    company = db.scalar(select(Company).where(Company.tax_id == data["tax_id"]))
    if company is not None:
        return company, False

    company = Company(**data)
    db.add(company)
    db.flush()  # asigna el ID sin cerrar la transacción
    return company, True


def _seed_users(db: Session) -> tuple[dict[str, User], int]:
    """Crea los usuarios demo que falten y los devuelve indexados por email."""
    users: dict[str, User] = {}
    created = 0

    for spec in DEMO_USERS:
        email = str(spec["email"]).lower()
        user = db.scalar(select(User).where(User.email == email))
        if user is None:
            user = User(
                name=str(spec["name"]),
                email=email,
                password_hash=hash_password(str(spec["password"])),
                role=spec["role"],
                is_active=True,
            )
            db.add(user)
            db.flush()
            created += 1
        users[email] = user

    return users, created


def _seed_assignments(companies: Sequence[Company], users: dict[str, User]) -> None:
    """Asigna las empresas demo a los usuarios y los guardias a la supervisora."""
    for company in companies:
        for email in (SUPERVISOR_EMAIL, *GUARD_EMAILS, COMPANY_USER_EMAIL):
            user = users[email]
            if company not in user.companies:
                user.companies.append(company)

    supervisor = users[SUPERVISOR_EMAIL]
    for email in GUARD_EMAILS:
        guard = users[email]
        if guard not in supervisor.supervised_guards:
            supervisor.supervised_guards.append(guard)


def _seed_checkpoints(
    db: Session,
    company: Company,
    specs: tuple[dict[str, Any], ...] = DEMO_CHECKPOINTS,
) -> int:
    """Crea los puntos demo que falten y completa sus datos físicos.

    En bases sembradas antes de la geovalla se completan las coordenadas y, en
    empresas NFC, el ``uid_nfc`` de cada etiqueta. Los UID ficticios de seeds
    anteriores se actualizan a las etiquetas reales; un UID configurado por el
    cliente se respeta.
    """
    existing = {
        checkpoint.code: checkpoint
        for checkpoint in db.scalars(
            select(Checkpoint).where(
                Checkpoint.company_id == company.id,
                Checkpoint.code.in_([str(spec["code"]) for spec in specs]),
            )
        )
    }

    created = 0
    for spec in specs:
        code = str(spec["code"])
        checkpoint = existing.get(code)
        uid_nfc = spec.get("uid_nfc")

        if checkpoint is not None:
            if (
                checkpoint.latitude is None
                and spec.get("latitude") is not None
                and spec.get("longitude") is not None
            ):
                checkpoint.latitude = float(spec["latitude"])
                checkpoint.longitude = float(spec["longitude"])
            if uid_nfc is not None and (
                checkpoint.uid_nfc is None
                or checkpoint.uid_nfc in LEGACY_DEMO_NFC_UIDS
            ):
                checkpoint.uid_nfc = str(uid_nfc)
            continue

        db.add(
            Checkpoint(
                company_id=company.id,
                name=str(spec["name"]),
                code=code,
                uid_nfc=str(uid_nfc) if uid_nfc is not None else None,
                location_description=str(spec["location_description"]),
                latitude=(
                    float(spec["latitude"]) if spec.get("latitude") is not None else None
                ),
                longitude=(
                    float(spec["longitude"])
                    if spec.get("longitude") is not None
                    else None
                ),
                geofence_radius_m=int(spec.get("geofence_radius_m", 50)),
                is_active=True,
            )
        )
        created += 1
    return created


def _seed_rounds(
    db: Session,
    companies: dict[str, Company],
    users: dict[str, User],
    now: datetime,
) -> tuple[int, int]:
    """Crea las rondas demo con sus checkpoints; omite las ya existentes."""
    rounds_created = 0
    logs_created = 0

    # ``SessionLocal`` usa ``autoflush=False``: se confirman los IDs de los
    # checkpoints recién sembrados antes de asociarlos a las marcaciones.
    db.flush()

    checkpoints_by_code = {
        checkpoint.code: checkpoint
        for checkpoint in db.scalars(
            select(Checkpoint).where(
                Checkpoint.company_id.in_(
                    [company.id for company in companies.values()]
                )
            )
        )
    }

    for spec in DEMO_ROUNDS:
        company = companies[str(spec["company"])]
        # Clave natural del seed: empresa + estado + observaciones.
        exists = db.scalar(
            select(Round).where(
                Round.company_id == company.id,
                Round.status == spec["status"],
                Round.observations == spec["observations"],
            )
        )
        if exists is not None:
            continue

        guard = users[str(spec["guard"])]
        round_obj = Round(
            company_id=company.id,
            guard_id=guard.id,
            status=spec["status"],
            start_time=_minutes_ago(now, spec["start_minutes_ago"]),
            end_time=_minutes_ago(now, spec["end_minutes_ago"]),
            paused_at=_minutes_ago(now, spec.get("paused_minutes_ago")),
            paused_seconds=int(spec.get("paused_seconds", 0)),
            last_activity_at=_minutes_ago(
                now, spec.get("last_activity_minutes_ago")
            ),
            cancel_reason=spec.get("cancel_reason"),
            observations=str(spec["observations"]),
        )
        db.add(round_obj)
        db.flush()  # necesitamos round_obj.id para los logs

        for log_spec in spec["logs"]:
            code = str(log_spec["code"])
            checkpoint = checkpoints_by_code.get(code)
            # En los puntos NFC el log guarda el UID físico de la etiqueta,
            # igual que hace la API al registrar una marcación.
            tag_id = (
                checkpoint.uid_nfc
                if checkpoint is not None and checkpoint.uid_nfc
                else code
            )
            db.add(
                RoundLog(
                    round_id=round_obj.id,
                    checkpoint_id=checkpoint.id if checkpoint is not None else None,
                    nfc_tag_id=tag_id,
                    checkpoint_name=str(
                        log_spec.get("name")
                        or (checkpoint.name if checkpoint else code)
                    ),
                    timestamp=_minutes_ago(now, int(log_spec["minutes_ago"])),
                    elapsed_seconds=log_spec.get("elapsed_seconds"),
                    status=log_spec.get("status", RoundLogStatus.OK),
                )
            )
            logs_created += 1

        rounds_created += 1

    return rounds_created, logs_created


def _seed_tasks(
    db: Session,
    companies: dict[str, Company],
    users: dict[str, User],
    today: date,
) -> tuple[dict[str, Task], int]:
    """Crea las tareas demo que falten y devuelve las sembradas por título.

    La clave natural del seed es ``(company_id, title)``: volver a ejecutarlo
    no duplica tareas ni pisa las que el usuario haya editado.
    """
    created = 0
    seeded: dict[str, Task] = {}

    for spec in DEMO_TASKS:
        company = companies[str(spec["company"])]
        title = str(spec["title"])
        task = db.scalar(
            select(Task).where(Task.company_id == company.id, Task.title == title)
        )
        if task is None:
            guard_email = spec.get("guard")
            days_of_week = spec.get("days_of_week")
            specific_date_days = spec.get("specific_date_days")
            task = Task(
                company_id=company.id,
                guard_id=users[str(guard_email)].id if guard_email else None,
                title=title,
                description=str(spec["description"]),
                task_type=spec["task_type"],
                is_recurring=bool(spec["is_recurring"]),
                days_of_week=(
                    ",".join(str(day) for day in days_of_week)
                    if days_of_week
                    else None
                ),
                specific_date=(
                    today + timedelta(days=int(specific_date_days))
                    if specific_date_days is not None
                    else None
                ),
                due_time=spec.get("due_time"),
                is_active=True,
                created_by_id=users[SUPERVISOR_EMAIL].id,
            )
            db.add(task)
            created += 1
        seeded[title] = task

    db.flush()  # asigna el ID de las tareas nuevas antes de crear ejecuciones
    return seeded, created


def _seed_task_executions(
    db: Session,
    tasks: Sequence[Task],
    users: dict[str, User],
    now: datetime,
) -> int:
    """Crea ejecuciones de ejemplo de la semana en curso (lunes … hoy).

    Los días ya transcurridos mezclan tareas completadas y no completadas para
    que la gráfica semanal del móvil tenga datos realistas. Las tareas de hoy
    quedan pendientes (salvo alguna ya completada) para practicar el parte
    diario. Si la ejecución ya existe no se toca: el seguimiento real manda.
    """
    today = now.date()
    monday = today - timedelta(days=today.weekday())
    default_completer = users[GUARD_EMAILS[0]]
    users_by_id = {user.id: user for user in users.values()}

    existing = {
        (task_id, execution_date)
        for task_id, execution_date in db.execute(
            select(TaskExecution.task_id, TaskExecution.execution_date)
        )
    }

    created = 0
    for task_index, task in enumerate(tasks):
        for offset in range((today - monday).days + 1):
            day = monday + timedelta(days=offset)
            if not task.applies_on(day) or (task.id, day) in existing:
                continue

            due_at = task.due_at_for(day)
            completer = users_by_id.get(task.guard_id) or default_completer
            execution = TaskExecution(
                task_id=task.id,
                execution_date=day,
                due_at=due_at,
                status=TaskExecutionStatus.PENDING,
            )

            if day < today:
                if (task_index + offset) % 3 == 0:
                    execution.status = TaskExecutionStatus.NOT_COMPLETED
                    execution.modified_at = due_at + timedelta(minutes=1)
                else:
                    execution.status = TaskExecutionStatus.COMPLETED
                    execution.completed_by_id = completer.id
                    execution.completed_at = due_at - timedelta(minutes=20)
                    execution.modified_by_id = completer.id
                    execution.modified_at = due_at - timedelta(minutes=20)
            elif task_index % 3 == 0:
                completed_at = min(now - timedelta(minutes=5), due_at)
                execution.status = TaskExecutionStatus.COMPLETED
                execution.completed_by_id = completer.id
                execution.completed_at = completed_at
                execution.modified_by_id = completer.id
                execution.modified_at = completed_at

            db.add(execution)
            created += 1

    if created:
        db.commit()
    return created


def seed_demo_data(db: Session) -> dict[str, int]:
    """Siembra empresas, usuarios, asignaciones, puntos, tareas y rondas demo.

    Returns:
        Contadores de registros creados: ``companies``, ``users``,
        ``checkpoints``, ``tasks``, ``task_executions``, ``rounds`` y ``logs``.
        En una segunda ejecución todos valen ``0``.
    """
    now = datetime.now(timezone.utc)

    # Una empresa QR (puntos impresos) y otra NFC (etiquetas físicas).
    companies: dict[str, Company] = {}
    companies_created = 0
    checkpoints_created = 0
    for key, company_spec, checkpoint_specs in (
        ("qr", DEMO_COMPANY, DEMO_CHECKPOINTS),
        ("nfc", DEMO_NFC_COMPANY, DEMO_NFC_CHECKPOINTS),
    ):
        company, company_created = _seed_company(db, company_spec)
        companies[key] = company
        companies_created += int(company_created)
        checkpoints_created += _seed_checkpoints(db, company, checkpoint_specs)

    users, users_created = _seed_users(db)
    _seed_assignments(tuple(companies.values()), users)
    seeded_tasks, tasks_created = _seed_tasks(db, companies, users, now.date())
    task_executions_created = _seed_task_executions(
        db, tuple(seeded_tasks.values()), users, now
    )
    rounds_created, logs_created = _seed_rounds(db, companies, users, now)
    db.commit()

    stats = {
        "companies": companies_created,
        "users": users_created,
        "checkpoints": checkpoints_created,
        "tasks": tasks_created,
        "task_executions": task_executions_created,
        "rounds": rounds_created,
        "logs": logs_created,
    }
    logger.info(
        "Seed completado -> empresas nuevas: %d | usuarios nuevos: %d | "
        "puntos de control nuevos: %d | tareas nuevas: %d | "
        "ejecuciones de tareas nuevas: %d | rondas nuevas: %d | logs nuevos: %d",
        companies_created,
        users_created,
        checkpoints_created,
        tasks_created,
        task_executions_created,
        rounds_created,
        logs_created,
    )
    return stats
