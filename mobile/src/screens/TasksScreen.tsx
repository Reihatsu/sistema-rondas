/**
 * Tareas de vigilancia del día.
 *
 * El backend genera el parte al consultarlo: crea las ejecuciones que falten,
 * vence las pendientes caducadas y devuelve la lista ordenada por hora límite.
 *
 * Reglas por rol:
 * - `GUARD`: ve su propio parte y completa las tareas pendientes antes de que
 *   venza su hora límite. Una vez vencidas quedan bloqueadas (solo supervisión
 *   puede corregirlas con una nota).
 * - `SUPERVISOR` / `ADMIN`: consultan el parte de sus empresas y también pueden
 *   completar las pendientes desde el móvil.
 * - `COMPANY_USER`: solo consulta.
 */

import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter, type Href } from 'expo-router';

import { getErrorMessage } from '@/api/client';
import { completeTaskExecution, listDailyTasks } from '@/api/tasks';
import type { TaskExecution, TaskExecutionStatus } from '@/api/types';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/hooks/use-theme';
import {
  formatPlainDate,
  formatTime,
  todayIsoDate,
  toIsoDate,
} from '@/utils/datetime';

const ACCENT = '#208AEF';
const SUCCESS = '#15803D';
const DANGER = '#D93025';
const WARNING = '#B45309';
const NEUTRAL = '#60646C';

const STATUS_LABELS: Record<TaskExecutionStatus, string> = {
  PENDING: 'Pendiente',
  COMPLETED: 'Completada',
  NOT_COMPLETED: 'No completada',
};

const STATUS_COLORS: Record<TaskExecutionStatus, string> = {
  PENDING: WARNING,
  COMPLETED: SUCCESS,
  NOT_COMPLETED: DANGER,
};

type StatusFilter = 'ALL' | TaskExecutionStatus;

const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'ALL', label: 'Todas' },
  { value: 'PENDING', label: 'Pendientes' },
  { value: 'COMPLETED', label: 'Completadas' },
  { value: 'NOT_COMPLETED', label: 'No completadas' },
];

/** Suma o resta días a una fecha `aaaa-mm-dd` sin desfases de zona horaria. */
function shiftIsoDate(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(year, (month ?? 1) - 1, day ?? 1);
  date.setDate(date.getDate() + days);

  return toIsoDate(date);
}

function StatusChip({ status }: { status: TaskExecutionStatus }) {
  const color = STATUS_COLORS[status];

  return (
    <View style={[styles.statusChip, { backgroundColor: color }]}>
      <ThemedText type="code" style={styles.onAccent}>
        {STATUS_LABELS[status]}
      </ThemedText>
    </View>
  );
}

function TaskCard({
  execution,
  canComplete,
  isCompleting,
  onComplete,
}: {
  execution: TaskExecution;
  canComplete: boolean;
  isCompleting: boolean;
  onComplete: (execution: TaskExecution) => void;
}) {
  const theme = useTheme();
  const isLocked = execution.status === 'NOT_COMPLETED';
  const isPending = execution.status === 'PENDING';
  const borderColor = isLocked
    ? DANGER
    : execution.status === 'COMPLETED'
      ? SUCCESS
      : theme.backgroundSelected;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.backgroundElement,
          borderColor,
        },
      ]}>
      <View style={styles.cardTop}>
        <ThemedText type="smallBold" style={styles.dueTime}>
          {formatTime(execution.due_at) || '—'}
        </ThemedText>
        <StatusChip status={execution.status} />
      </View>

      <ThemedText type="smallBold">{execution.task.title}</ThemedText>

      <ThemedText type="small" themeColor="textSecondary">
        {execution.task.company?.name ?? 'Mi empresa'}
        {execution.task.guard?.name
          ? ` · Asignada a ${execution.task.guard.name}`
          : ' · Cualquier guardia'}
      </ThemedText>

      {execution.task.description ? (
        <ThemedText type="small" themeColor="textSecondary">
          {execution.task.description}
        </ThemedText>
      ) : null}

      {execution.status === 'COMPLETED' ? (
        <ThemedText type="small" style={styles.successText}>
          Completada por {execution.completed_by?.name ?? 'el guardia'}
          {execution.completed_at
            ? ` a las ${formatTime(execution.completed_at)}`
            : ''}
        </ThemedText>
      ) : null}

      {isLocked ? (
        <>
          <ThemedText type="small" style={styles.dangerText}>
            Vencida y bloqueada: solo un supervisor puede corregirla.
          </ThemedText>
          {execution.supervisor_note ? (
            <ThemedText type="small" themeColor="textSecondary">
              Nota de supervisión: {execution.supervisor_note}
            </ThemedText>
          ) : null}
        </>
      ) : null}

      {isPending && canComplete ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Completar la tarea ${execution.task.title}`}
          accessibilityState={{ disabled: isCompleting, busy: isCompleting }}
          disabled={isCompleting}
          onPress={() => onComplete(execution)}
          style={({ pressed }) => [
            styles.completeButton,
            {
              backgroundColor: ACCENT,
              opacity: isCompleting ? 0.6 : pressed ? 0.85 : 1,
            },
          ]}>
          {isCompleting ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <ThemedText type="smallBold" style={styles.onAccent}>
              Completar tarea
            </ThemedText>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

export default function TasksScreen() {
  const { user } = useAuth();
  const theme = useTheme();
  const router = useRouter();

  const role = user?.role;
  const canComplete =
    role === 'ADMIN' || role === 'SUPERVISOR' || role === 'GUARD';

  const [selectedDate, setSelectedDate] = useState<string>(() => todayIsoDate());
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [executions, setExecutions] = useState<TaskExecution[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [completingId, setCompletingId] = useState<number | null>(null);

  /** Descarta respuestas antiguas al cambiar de fecha rápidamente. */
  const requestIdRef = useRef(0);
  /** Fecha del último parte cargado; decide si se muestra el indicador. */
  const loadedDateRef = useRef<string | null>(null);

  const load = useCallback(
    async (mode: 'initial' | 'refresh', targetDate: string) => {
      const requestId = requestIdRef.current + 1;
      requestIdRef.current = requestId;

      if (mode === 'initial') {
        setIsLoading(true);
        setIsRefreshing(false);
      } else {
        setIsRefreshing(true);
      }

      setError(null);

      try {
        const daily = await listDailyTasks({ date: targetDate });

        if (requestId !== requestIdRef.current) {
          return;
        }

        setExecutions(daily);
        loadedDateRef.current = targetDate;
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
    [],
  );

  // Al volver a la pantalla se regenera el parte: el backend vence las tareas
  // caducadas y el guardia ve el estado real sin pulsar «Actualizar». Si la
  // fecha ya estaba cargada se conserva la lista visible mientras se refresca.
  useFocusEffect(
    useCallback(() => {
      const mode = loadedDateRef.current === selectedDate ? 'refresh' : 'initial';
      void load(mode, selectedDate);
    }, [load, selectedDate]),
  );

  /** Totales de la jornada completa, independientes del filtro elegido. */
  const summary = useMemo(() => {
    const counts = { PENDING: 0, COMPLETED: 0, NOT_COMPLETED: 0 };

    executions.forEach((execution) => {
      counts[execution.status] += 1;
    });

    return counts;
  }, [executions]);

  /**
   * El filtro es local: el parte de un día es corto y así los contadores del
   * resumen siempre reflejan la jornada completa.
   */
  const visibleExecutions = useMemo(() => {
    const ordered = [...executions].sort((left, right) =>
      left.due_at.localeCompare(right.due_at),
    );

    if (statusFilter === 'ALL') {
      return ordered;
    }

    return ordered.filter((execution) => execution.status === statusFilter);
  }, [executions, statusFilter]);

  const isToday = selectedDate === todayIsoDate();

  function handleComplete(execution: TaskExecution) {
    Alert.alert(
      'Completar tarea',
      `¿Confirma que «${execution.task.title}» fue realizada? Se registrará su usuario y la hora actual.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Completar',
          onPress: () => {
            void (async () => {
              setCompletingId(execution.id);
              setError(null);
              setNotice(null);

              try {
                await completeTaskExecution(execution.id);
                setNotice('Tarea completada correctamente.');
                await load('refresh', selectedDate);
              } catch (completeError) {
                setError(getErrorMessage(completeError));
                // El backend pudo vencer la tarea al rechazar la acción: se
                // recarga para mostrar su estado real como no completada.
                await load('refresh', selectedDate);
              } finally {
                setCompletingId(null);
              }
            })();
          },
        },
      ],
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Volver al inicio"
            hitSlop={8}
            onPress={() => {
              router.replace('/' as Href);
            }}
            style={styles.backButton}>
            <ThemedText type="smallBold" style={styles.backLabel}>
              ‹ Inicio
            </ThemedText>
          </Pressable>

          <ThemedText type="code" themeColor="textSecondary">
            TAREAS DE VIGILANCIA
          </ThemedText>
          <ThemedText type="subtitle">Parte del día</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {canComplete
              ? 'Complete sus tareas antes de la hora límite. Al vencer quedan bloqueadas y solo supervisión puede corregirlas.'
              : 'Consulte el cumplimiento de las tareas programadas de sus empresas.'}
          </ThemedText>
        </View>

        {notice ? (
          <View style={[styles.banner, { borderColor: SUCCESS }]}>
            <ThemedText type="small" style={styles.successText}>
              {notice}
            </ThemedText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cerrar aviso"
              hitSlop={8}
              onPress={() => setNotice(null)}>
              <ThemedText type="smallBold" style={styles.successText}>
                ✕
              </ThemedText>
            </Pressable>
          </View>
        ) : null}

        {error ? (
          <View style={[styles.banner, { borderColor: DANGER }]}>
            <ThemedText type="small" style={styles.dangerText}>
              {error}
            </ThemedText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Reintentar la carga del parte"
              hitSlop={8}
              onPress={() => {
                void load('refresh', selectedDate);
              }}>
              <ThemedText type="smallBold" style={styles.dangerText}>
                Reintentar
              </ThemedText>
            </Pressable>
          </View>
        ) : null}

        {isLoading ? (
          <View style={styles.centered}>
            <ActivityIndicator color={ACCENT} />
            <ThemedText type="small" themeColor="textSecondary">
              Generando el parte del día…
            </ThemedText>
          </View>
        ) : (
          <FlatList
            data={visibleExecutions}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={() => {
                  void load('refresh', selectedDate);
                }}
                tintColor={ACCENT}
              />
            }
            ListHeaderComponent={
              <View style={styles.listHeader}>

                <View style={styles.dateRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Ver el día anterior"
                    onPress={() =>
                      setSelectedDate((current) => shiftIsoDate(current, -1))
                    }
                    style={({ pressed }) => [
                      styles.dateButton,
                      {
                        borderColor: theme.backgroundSelected,
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}>
                    <ThemedText type="smallBold">‹</ThemedText>
                  </Pressable>

                  <View style={styles.dateLabel}>
                    <ThemedText type="smallBold">
                      {isToday ? 'Hoy' : formatPlainDate(selectedDate)}
                    </ThemedText>
                    <ThemedText type="code" themeColor="textSecondary">
                      {formatPlainDate(selectedDate)}
                    </ThemedText>
                  </View>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Ver el día siguiente"
                    onPress={() =>
                      setSelectedDate((current) => shiftIsoDate(current, 1))
                    }
                    style={({ pressed }) => [
                      styles.dateButton,
                      {
                        borderColor: theme.backgroundSelected,
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}>
                    <ThemedText type="smallBold">›</ThemedText>
                  </Pressable>

                  {isToday ? null : (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Volver al día de hoy"
                      onPress={() => setSelectedDate(todayIsoDate())}
                      style={({ pressed }) => [
                        styles.todayButton,
                        { opacity: pressed ? 0.8 : 1 },
                      ]}>
                      <ThemedText type="smallBold" style={styles.onAccent}>
                        Hoy
                      </ThemedText>
                    </Pressable>
                  )}
                </View>

                <View style={styles.summaryRow}>
                  <ThemedText type="small" themeColor="textSecondary">
                    Pendientes {summary.PENDING}
                  </ThemedText>
                  <ThemedText type="small" style={styles.successText}>
                    Completadas {summary.COMPLETED}
                  </ThemedText>
                  <ThemedText type="small" style={styles.dangerText}>
                    No completadas {summary.NOT_COMPLETED}
                  </ThemedText>
                </View>

                <View style={styles.filtersRow}>
                  {FILTERS.map((filter) => {
                    const isSelected = statusFilter === filter.value;

                    return (
                      <Pressable
                        key={filter.value}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        accessibilityLabel={`Filtrar por ${filter.label}`}
                        onPress={() => setStatusFilter(filter.value)}
                        style={({ pressed }) => [
                          styles.filterChip,
                          {
                            borderColor: isSelected
                              ? ACCENT
                              : theme.backgroundSelected,
                            backgroundColor: isSelected
                              ? ACCENT
                              : theme.backgroundElement,
                            opacity: pressed ? 0.85 : 1,
                          },
                        ]}>
                        <ThemedText
                          type="small"
                          style={isSelected ? styles.onAccent : undefined}>
                          {filter.label}
                        </ThemedText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            }
            ListEmptyComponent={
              <View style={styles.empty}>
                <ThemedText type="smallBold">
                  No hay tareas para esta fecha
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {statusFilter === 'ALL'
                    ? 'Las tareas recurrentes generan su ejecución al abrir el parte del día. Revise otra fecha o consulte a su supervisor.'
                    : 'Ninguna tarea coincide con el filtro seleccionado.'}
                </ThemedText>
              </View>
            }
            renderItem={({ item }) => (
              <TaskCard
                execution={item}
                canComplete={canComplete}
                isCompleting={completingId === item.id}
                onComplete={handleComplete}
              />
            )}
          />
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  safeArea: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
  },
  header: {
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.two,
  },
  backButton: {
    alignSelf: 'flex-start',
  },
  backLabel: {
    color: ACCENT,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    marginHorizontal: Spacing.four,
    marginBottom: Spacing.two,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  listContent: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.five,
    gap: Spacing.three,
  },
  listHeader: {
    gap: Spacing.three,
    paddingTop: Spacing.two,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  dateButton: {
    borderWidth: 1,
    borderRadius: Spacing.two,
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateLabel: {
    flex: 1,
    alignItems: 'center',
    gap: Spacing.half,
  },
  todayButton: {
    backgroundColor: ACCENT,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  summaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.three,
  },
  filtersRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  filterChip: {
    borderWidth: 1,
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  empty: {
    gap: Spacing.two,
    paddingVertical: Spacing.five,
    alignItems: 'center',
  },
  card: {
    borderWidth: 1,
    borderRadius: Spacing.three,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  dueTime: {
    fontSize: 20,
    lineHeight: 26,
  },
  statusChip: {
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
  },
  onAccent: {
    color: '#FFFFFF',
  },
  completeButton: {
    borderRadius: Spacing.two,
    paddingVertical: Spacing.three,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    marginTop: Spacing.one,
  },
  successText: {
    color: SUCCESS,
  },
  dangerText: {
    color: DANGER,
  },
});

