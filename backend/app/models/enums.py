"""Enumeraciones compartidas por modelos y esquemas."""

from __future__ import annotations

import enum

from sqlalchemy import Enum as SAEnum


class UserRole(str, enum.Enum):
    """Roles disponibles en el sistema."""

    ADMIN = "ADMIN"
    SUPERVISOR = "SUPERVISOR"
    COMPANY_USER = "COMPANY_USER"
    GUARD = "GUARD"


class PointType(str, enum.Enum):
    """Tecnología con la que se identifican los puntos de una empresa."""

    QR = "QR"
    NFC = "NFC"


class RoundStatus(str, enum.Enum):
    """Ciclo de vida de una ronda."""

    PENDING = "PENDING"
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"
    PAUSED = "PAUSED"


class RoundLogStatus(str, enum.Enum):
    """Resultado de la lectura de un checkpoint NFC."""

    OK = "OK"
    INCIDENT = "INCIDENT"
    SKIPPED = "SKIPPED"


class RoundCheckpointStatus(str, enum.Enum):
    """Estado operativo de un checkpoint dentro de una ronda.

    No se persiste: se calcula a partir de la existencia de una marcación para
    el punto en la ronda.
    """

    PENDING = "PENDING"
    COMPLETED = "COMPLETED"


class TaskType(str, enum.Enum):
    """Naturaleza de una tarea de vigilancia.

    * ``MANUAL``: encargo puntual creado por un supervisor o administrador.
    * ``ROUTINE``: trabajo habitual del puesto (rondas internas, revisión de
      cámaras, apertura/cierre de accesos…).
    """

    MANUAL = "MANUAL"
    ROUTINE = "ROUTINE"


class TaskExecutionStatus(str, enum.Enum):
    """Estado de la ejecución diaria de una tarea.

    ``NOT_COMPLETED`` lo asigna el sistema cuando vence la hora límite sin que
    el guardia la complete. A partir de ese momento la tarea queda bloqueada y
    solo un supervisor o administrador puede corregirla con una nota.
    """

    PENDING = "PENDING"
    COMPLETED = "COMPLETED"
    NOT_COMPLETED = "NOT_COMPLETED"


def sa_enum(enum_class: type[enum.Enum], name: str) -> SAEnum:
    """Crea una columna ``Enum`` que persiste los *valores* del Enum.

    Por defecto SQLAlchemy persistiría los nombres de los miembros. Aquí ambos
    coinciden, pero se deja explícito para evitar sorpresas si cambian.
    """
    return SAEnum(
        enum_class,
        name=name,
        values_callable=lambda members: [member.value for member in members],
        native_enum=True,
        validate_strings=True,
    )


user_role_type = sa_enum(UserRole, "user_role")
point_type_type = sa_enum(PointType, "point_type")
round_status_type = sa_enum(RoundStatus, "round_status")
round_log_status_type = sa_enum(RoundLogStatus, "round_log_status")
task_type_type = sa_enum(TaskType, "task_type")
task_execution_status_type = sa_enum(TaskExecutionStatus, "task_execution_status")
