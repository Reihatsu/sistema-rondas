/**
 * Endpoints de Tareas de Vigilancia (`/tasks`).
 *
 * El móvil usa principalmente el parte del día (`GET /tasks/daily`): el backend
 * genera las ejecuciones que falten para la fecha, marca como `NOT_COMPLETED`
 * las que vencieron y devuelve la lista ordenada por hora límite.
 *
 * Permisos del backend:
 * - `ADMIN` / `SUPERVISOR`: consultan y completan las tareas de sus empresas.
 * - `COMPANY_USER`: solo consulta.
 * - `GUARD`: ve su propio parte (tareas asignadas a él y las sin guardia) y
 *   puede completar las pendientes antes de su hora límite.
 */

import api from '@/api/client';
import type {
  Paginated,
  Task,
  TaskExecution,
  TaskExecutionStatus,
} from '@/api/types';

export interface ListTasksParams {
  page?: number;
  page_size?: number;
  /** Busca en título y descripción. */
  search?: string;
  company_id?: number;
  guard_id?: number;
  is_active?: boolean;
}

export interface ListDailyTasksParams {
  /** Fecha a consultar en formato `aaaa-mm-dd`; por defecto, hoy. */
  date?: string;
  company_id?: number;
  /**
   * Filtra las tareas de un guardia y las no asignadas.
   * El backend lo ignora para usuarios con rol `GUARD`.
   */
  guard_id?: number;
  status?: TaskExecutionStatus;
}

/** `GET /tasks`: listado paginado según el alcance del usuario. */
export async function listTasks(
  params: ListTasksParams = {},
): Promise<Paginated<Task>> {
  const { data } = await api.get<Paginated<Task>>('/tasks', { params });
  return data;
}

/** `GET /tasks/daily`: parte del día con las ejecuciones generadas. */
export async function listDailyTasks(
  params: ListDailyTasksParams = {},
): Promise<TaskExecution[]> {
  const { data } = await api.get<TaskExecution[]>('/tasks/daily', { params });
  return data;
}

/** `POST /tasks/executions/{id}/complete`: el guardia marca la tarea hecha. */
export async function completeTaskExecution(
  executionId: number,
): Promise<TaskExecution> {
  const { data } = await api.post<TaskExecution>(
    `/tasks/executions/${executionId}/complete`,
  );
  return data;
}

export const tasksApi = {
  list: listTasks,
  daily: listDailyTasks,
  complete: completeTaskExecution,
};
