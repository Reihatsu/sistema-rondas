/**
 * Actividad semanal de tareas para la pantalla de inicio.
 *
 * El backend no expone un resumen semanal: se compone en el cliente pidiendo el
 * parte diario (`GET /tasks/daily`) de lunes a hoy. Los días futuros de la
 * semana no se consultan para no generar ejecuciones anticipadas. Para un
 * guardia el backend filtra automáticamente su propio parte.
 *
 * Si algún día falla (por ejemplo, sin conexión puntual) se conservan los datos
 * disponibles y se avisa en `error` para poder reintentar.
 */

import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { getErrorMessage } from '@/api/client';
import { listDailyTasks } from '@/api/tasks';
import { todayIsoDate, toIsoDate } from '@/utils/datetime';

/** Iniciales de los días ISO (lunes a domingo). */
export const WEEKDAY_INITIALS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as const;

export interface WeeklyTaskDay {
  /** Fecha local `aaaa-mm-dd`. */
  date: string;
  /** Día ISO: 1 = lunes … 7 = domingo. */
  weekday: number;
  initial: string;
  isToday: boolean;
  isFuture: boolean;
  completed: number;
  notCompleted: number;
  pending: number;
}

export interface WeeklyTaskStats {
  days: WeeklyTaskDay[];
  completed: number;
  notCompleted: number;
  pending: number;
  total: number;
  /** Porcentaje de cumplimiento sobre lo ya evaluado (completadas + vencidas). */
  complianceRate: number;
}

/** Lunes (00:00 local) de la semana que contiene `reference`. */
export function getWeekStart(reference: Date): Date {
  const day = reference.getDay();
  const offset = day === 0 ? -6 : 1 - day;

  return new Date(
    reference.getFullYear(),
    reference.getMonth(),
    reference.getDate() + offset,
  );
}

/** Los siete días (lunes a domingo) de la semana local actual. */
export function buildCurrentWeek(reference: Date = new Date()): WeeklyTaskDay[] {
  const start = getWeekStart(reference);
  const today = todayIsoDate();

  return WEEKDAY_INITIALS.map((initial, index) => {
    const date = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + index,
    );
    const iso = toIsoDate(date);

    return {
      date: iso,
      weekday: index + 1,
      initial,
      isToday: iso === today,
      isFuture: iso > today,
      completed: 0,
      notCompleted: 0,
      pending: 0,
    };
  });
}

function summarize(days: WeeklyTaskDay[]): WeeklyTaskStats {
  const completed = days.reduce((total, day) => total + day.completed, 0);
  const notCompleted = days.reduce((total, day) => total + day.notCompleted, 0);
  const pending = days.reduce((total, day) => total + day.pending, 0);
  const evaluated = completed + notCompleted;

  return {
    days,
    completed,
    notCompleted,
    pending,
    total: completed + notCompleted + pending,
    complianceRate: evaluated === 0 ? 0 : Math.round((completed / evaluated) * 100),
  };
}

interface DayCounts {
  completed: number;
  notCompleted: number;
  pending: number;
}

export function useWeeklyTasks(enabled: boolean) {
  const [stats, setStats] = useState<WeeklyTaskStats | null>(null);
  const [isLoading, setIsLoading] = useState(enabled);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadedRef = useRef(false);
  const requestIdRef = useRef(0);

  const load = useCallback(
    async (mode: 'initial' | 'refresh') => {
      if (!enabled) {
        return;
      }

      const requestId = requestIdRef.current + 1;
      requestIdRef.current = requestId;

      if (mode === 'initial') {
        setIsLoading(true);
      } else {
        setIsRefreshing(true);
      }
      setError(null);

      const days = buildCurrentWeek();
      const targetDays = days.filter((day) => !day.isFuture);

      try {
        const results = await Promise.all(
          targetDays.map(async (day) => {
            try {
              return {
                date: day.date,
                executions: await listDailyTasks({ date: day.date }),
              };
            } catch {
              return { date: day.date, executions: null };
            }
          }),
        );

        if (requestId !== requestIdRef.current) {
          return;
        }

        const failed = results.filter((result) => result.executions === null).length;

        if (failed === targetDays.length) {
          throw new Error('No se pudo consultar la actividad de la semana.');
        }

        const counts = new Map<string, DayCounts>();
        results.forEach(({ date, executions }) => {
          const bucket: DayCounts = { completed: 0, notCompleted: 0, pending: 0 };
          (executions ?? []).forEach((execution) => {
            if (execution.status === 'COMPLETED') {
              bucket.completed += 1;
            } else if (execution.status === 'NOT_COMPLETED') {
              bucket.notCompleted += 1;
            } else {
              bucket.pending += 1;
            }
          });
          counts.set(date, bucket);
        });

        const nextDays = days.map((day) => ({
          ...day,
          ...(counts.get(day.date) ?? {}),
        }));

        setStats(summarize(nextDays));
        loadedRef.current = true;

        if (failed > 0) {
          setError('Algunos días no se cargaron; los datos pueden estar incompletos.');
        }
      } catch (loadError) {
        if (requestId !== requestIdRef.current) {
          return;
        }
        setError(getErrorMessage(loadError));
      } finally {
        if (requestId === requestIdRef.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [enabled],
  );

  useFocusEffect(
    useCallback(() => {
      if (!enabled) {
        setStats(null);
        setError(null);
        setIsLoading(false);
        loadedRef.current = false;
        return;
      }

      void load(loadedRef.current ? 'refresh' : 'initial');
    }, [enabled, load]),
  );

  const reload = useCallback(() => {
    void load('refresh');
  }, [load]);

  return { stats, isLoading, isRefreshing, error, reload };
}
