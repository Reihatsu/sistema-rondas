/** Etiquetas y utilidades de formato compartidas por la interfaz. */

export const ROLE_LABELS = {
  ADMIN: "Administrador",
  SUPERVISOR: "Supervisor",
  COMPANY_USER: "Usuario de empresa",
  GUARD: "Guardia",
};

export const HOME_BY_ROLE = {
  ADMIN: "/empresas",
  SUPERVISOR: "/guardias",
  COMPANY_USER: "/rondas",
  GUARD: "/rondas",
};

export function homeForRole(role) {
  return HOME_BY_ROLE[role] || "/login";
}

export const STATUS_LABELS = {
  PENDING: "Pendiente",
  IN_PROGRESS: "En curso",
  PAUSED: "Pausada",
  COMPLETED: "Completada",
  CANCELLED: "Cancelada",
};

export const LOG_STATUS_LABELS = {
  OK: "Correcto",
  INCIDENT: "Incidencia",
  SKIPPED: "Omitido",
};

/** Tecnología con la que se identifican los puntos de control de una empresa. */
export const POINT_TYPE_LABELS = {
  QR: "Código QR",
  NFC: "Etiqueta NFC",
};

export const POINT_TYPE_SHORT_LABELS = {
  QR: "QR",
  NFC: "NFC",
};

export const POINT_TYPE_TONES = {
  QR: "info",
  NFC: "purple",
};

export const TASK_TYPE_LABELS = {
  MANUAL: "Manual",
  ROUTINE: "Rutinaria",
};

export const TASK_TYPE_TONES = {
  MANUAL: "neutral",
  ROUTINE: "info",
};

/** Días ISO de la semana (1 = lunes … 7 = domingo). */
export const WEEKDAY_LABELS = {
  1: "Lun",
  2: "Mar",
  3: "Mié",
  4: "Jue",
  5: "Vie",
  6: "Sáb",
  7: "Dom",
};

export const WEEKDAY_FULL_LABELS = {
  1: "Lunes",
  2: "Martes",
  3: "Miércoles",
  4: "Jueves",
  5: "Viernes",
  6: "Sábado",
  7: "Domingo",
};

export const TASK_EXECUTION_STATUS_LABELS = {
  PENDING: "Pendiente",
  COMPLETED: "Completada",
  NOT_COMPLETED: "No completada",
};

export const TASK_EXECUTION_STATUS_TONES = {
  PENDING: "neutral",
  COMPLETED: "success",
  NOT_COMPLETED: "danger",
};

export const STATUS_TONES = {
  PENDING: "neutral",
  IN_PROGRESS: "info",
  PAUSED: "warning",
  COMPLETED: "success",
  CANCELLED: "danger",
};

export const LOG_STATUS_TONES = {
  OK: "success",
  INCIDENT: "danger",
  SKIPPED: "warning",
};

const dateTimeFormatter = new Intl.DateTimeFormat("es-ES", {
  dateStyle: "short",
  timeStyle: "short",
});

const dateFormatter = new Intl.DateTimeFormat("es-ES", { dateStyle: "medium" });

export function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dateTimeFormatter.format(date);
}

export function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dateFormatter.format(date);
}

/** Duración legible entre dos instantes ISO (o desde el inicio si no ha acabado). */
export function formatDuration(start, end) {
  if (!start) return "—";
  const from = new Date(start).getTime();
  const to = end ? new Date(end).getTime() : Date.now();
  if (Number.isNaN(from) || Number.isNaN(to) || to < from) return "—";
  const minutes = Math.round((to - from) / 60000);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return `${hours} h ${String(rest).padStart(2, "0")} min`;
}

/** Convierte un Date a valor aceptado por <input type="datetime-local">. */
export function toDateTimeLocal(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

/** Fecha de hoy (`YYYY-MM-DD`) en la zona horaria del navegador. */
export function todayIsoDate() {
  const pad = (value) => String(value).padStart(2, "0");
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Hora de un valor `HH:MM(:SS)`; "Fin del día" cuando no hay hora límite. */
export function formatTimeOfDay(value) {
  if (!value) return "Fin del día";
  const text = String(value);
  return text.length >= 5 ? text.slice(0, 5) : text;
}

/**
 * Fecha sin desfase de zona horaria.
 *
 * Los campos `date` del backend llegan como `YYYY-MM-DD`; `new Date()` los
 * interpreta como medianoche UTC y en zonas negativas mostraría el día previo.
 */
export function formatPlainDate(value) {
  if (!value) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (!match) return formatDate(value);
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/** Describe la programación de una tarea (días o fecha + hora límite). */
export function formatSchedule(task) {
  if (!task) return "—";
  const time = task.due_time ? formatTimeOfDay(task.due_time) : "fin del día";
  if (task.is_recurring) {
    const days = Array.isArray(task.days_of_week) ? task.days_of_week : [];
    const labels = days.map((day) => WEEKDAY_LABELS[day]).filter(Boolean);
    return `${labels.length ? labels.join(", ") : "Sin días"} · ${time}`;
  }
  return `${formatPlainDate(task.specific_date)} · ${time}`;
}

/**
 * Hora local `HH:MM` de una fecha ISO del backend.
 *
 * Se usa para la hora límite real de una ejecución (`due_at`), que puede caer
 * en el día siguiente cuando la tarea no tiene hora y vence a medianoche.
 */
export function formatLocalTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

