/**
 * Etiquetas y tonos de estado compartidos con el panel web.
 *
 * Los textos y tonos replican `frontend/src/utils/format.js` para que un mismo
 * estado se lea igual en el móvil y en la web.
 */

import type {
  PointType,
  RoundLogStatus,
  RoundStatus,
  TaskExecutionStatus,
  TaskType,
  UserRole,
} from '@/api/types';
import type { BadgeTone } from '@/constants/theme';

export interface StatusMeta {
  label: string;
  tone: BadgeTone;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Administrador',
  SUPERVISOR: 'Supervisor',
  COMPANY_USER: 'Usuario de empresa',
  GUARD: 'Guardia',
};

export const ROUND_STATUS_META: Record<RoundStatus, StatusMeta> = {
  PENDING: { label: 'Pendiente', tone: 'neutral' },
  IN_PROGRESS: { label: 'En curso', tone: 'info' },
  PAUSED: { label: 'Pausada', tone: 'warning' },
  COMPLETED: { label: 'Completada', tone: 'success' },
  CANCELLED: { label: 'Cancelada', tone: 'danger' },
};

export const ROUND_LOG_STATUS_META: Record<RoundLogStatus, StatusMeta> = {
  OK: { label: 'Correcto', tone: 'success' },
  INCIDENT: { label: 'Incidencia', tone: 'danger' },
  SKIPPED: { label: 'Omitido', tone: 'warning' },
};

export const TASK_STATUS_META: Record<TaskExecutionStatus, StatusMeta> = {
  PENDING: { label: 'Pendiente', tone: 'neutral' },
  COMPLETED: { label: 'Completada', tone: 'success' },
  NOT_COMPLETED: { label: 'No completada', tone: 'danger' },
};

export const TASK_TYPE_META: Record<TaskType, StatusMeta> = {
  MANUAL: { label: 'Manual', tone: 'neutral' },
  ROUTINE: { label: 'Rutinaria', tone: 'info' },
};

/** El tipo de punto usa etiquetas cortas (`QR`/`NFC`) en las insignias. */
export const POINT_TYPE_META: Record<
  PointType,
  { label: string; shortLabel: string; tone: BadgeTone }
> = {
  QR: { label: 'Código QR', shortLabel: 'QR', tone: 'info' },
  NFC: { label: 'Etiqueta NFC', shortLabel: 'NFC', tone: 'purple' },
};