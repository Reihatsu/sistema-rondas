/**
 * Tarjeta de actividad semanal de tareas.
 *
 * Inspirada en la gráfica de la referencia de diseño: cabecera con insignia de
 * estado, tres indicadores (completadas, no completadas y cumplimiento) y un
 * gráfico de barras de lunes a domingo. Cada barra muestra la tarea completada
 * en verde y la no completada en rojo sobre una pista suave; el día actual se
 * resalta con una cápsula morada. Los días futuros quedan sin relleno.
 */

import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { StatusBadge } from '@/components/status-badge';
import { ThemedText } from '@/components/themed-text';
import { Radii, Shadows, Spacing, type BadgeTone } from '@/constants/theme';
import type { WeeklyTaskStats } from '@/hooks/use-weekly-tasks';
import { useTheme } from '@/hooks/use-theme';

/** Altura de la pista de cada barra del gráfico. */
const BAR_HEIGHT = 108;

export interface WeeklyTaskChartProps {
  stats: WeeklyTaskStats | null;
  isLoading: boolean;
  isRefreshing?: boolean;
  error: string | null;
  onRetry: () => void;
}

function getStatusBadge(stats: WeeklyTaskStats | null): {
  tone: BadgeTone;
  label: string;
} {
  if (!stats || stats.total === 0) {
    return { tone: 'neutral', label: 'Sin tareas' };
  }
  if (stats.completed + stats.notCompleted === 0) {
    return { tone: 'info', label: 'Pendientes' };
  }
  if (stats.notCompleted === 0) {
    return { tone: 'success', label: 'Al día' };
  }
  if (stats.complianceRate >= 80) {
    return { tone: 'success', label: 'Buen ritmo' };
  }
  if (stats.complianceRate >= 50) {
    return { tone: 'warning', label: 'A mejorar' };
  }
  return { tone: 'danger', label: 'Atención' };
}

function StatBlock({
  value,
  label,
  color,
}: {
  value: string;
  label: string;
  color: string;
}) {
  const theme = useTheme();

  return (
    <View style={[styles.statBox, { backgroundColor: theme.backgroundElement }]}>
      <ThemedText type="heading" style={[styles.statValue, { color }]}>
        {value}
      </ThemedText>
      <ThemedText
        type="caption"
        themeColor="textSecondary"
        numberOfLines={1}
        style={styles.statLabel}>
        {label}
      </ThemedText>
    </View>
  );
}

export function WeeklyTaskChart({
  stats,
  isLoading,
  isRefreshing = false,
  error,
  onRetry,
}: WeeklyTaskChartProps) {
  const theme = useTheme();
  const badge = getStatusBadge(stats);
  const hasStats = stats !== null;
  const maxDay = hasStats
    ? Math.max(1, ...stats.days.map((day) => day.completed + day.notCompleted))
    : 1;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
        Shadows.card,
      ]}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <ThemedText type="heading">Actividad semanal</ThemedText>
          <ThemedText type="caption" themeColor="textSecondary">
            Tareas completadas vs no completadas
          </ThemedText>
        </View>
        <StatusBadge tone={badge.tone} label={badge.label} />
      </View>

      {isLoading && !hasStats ? (
        <View style={styles.stateBox}>
          <ActivityIndicator color={theme.accent} />
          <ThemedText type="small" themeColor="textSecondary">
            Cargando actividad semanal…
          </ThemedText>
        </View>
      ) : error && !hasStats ? (
        <View style={styles.stateBox}>
          <ThemedText
            type="small"
            themeColor="textSecondary"
            style={styles.stateText}>
            {error}
          </ThemedText>
          <Button
            variant="secondary"
            size="sm"
            label="Reintentar"
            accessibilityLabel="Reintentar la carga de la actividad semanal"
            onPress={onRetry}
          />
        </View>
      ) : hasStats ? (
        <>
          <View style={styles.statsRow}>
            <StatBlock
              value={String(stats.completed)}
              label="Completadas"
              color={theme.success}
            />
            <StatBlock
              value={String(stats.notCompleted)}
              label="No completadas"
              color={theme.danger}
            />
            <StatBlock
              value={`${stats.complianceRate}%`}
              label="Cumplimiento"
              color={theme.accentText}
            />
          </View>

          {stats.total === 0 ? (
            <View style={styles.emptyBox}>
              <ThemedText type="small" themeColor="textSecondary">
                Aún no hay tareas registradas esta semana. Cuando su supervisor le
                asigne tareas aparecerán aquí.
              </ThemedText>
            </View>
          ) : (
            <>
              <View style={styles.chart}>
                {stats.days.map((day) => {
                  const completedHeight = Math.round(
                    (day.completed / maxDay) * BAR_HEIGHT,
                  );
                  const notCompletedHeight = Math.round(
                    (day.notCompleted / maxDay) * BAR_HEIGHT,
                  );

                  return (
                    <View key={day.date} style={styles.dayColumn}>
                      <View
                        style={[
                          styles.track,
                          {
                            backgroundColor: theme.backgroundElement,
                            borderColor: day.isToday ? theme.accent : 'transparent',
                          },
                        ]}>
                        {notCompletedHeight > 0 ? (
                          <View
                            style={{
                              height: notCompletedHeight,
                              backgroundColor: theme.danger,
                            }}
                          />
                        ) : null}
                        {completedHeight > 0 ? (
                          <View
                            style={{
                              height: completedHeight,
                              backgroundColor: theme.success,
                            }}
                          />
                        ) : null}
                      </View>
                      <View
                        style={[
                          styles.dayLabel,
                          day.isToday && { backgroundColor: theme.accent },
                        ]}>
                        <ThemedText
                          type="caption"
                          style={[
                            styles.dayLabelText,
                            {
                              color: day.isToday
                                ? theme.onAccent
                                : theme.textSecondary,
                            },
                          ]}>
                          {day.initial}
                        </ThemedText>
                      </View>
                    </View>
                  );
                })}
              </View>

              <View style={styles.legendRow}>
                <View style={styles.legendItem}>
                  <View
                    style={[styles.legendDot, { backgroundColor: theme.success }]}
                  />
                  <ThemedText type="caption" themeColor="textSecondary">
                    Completadas
                  </ThemedText>
                </View>
                <View style={styles.legendItem}>
                  <View
                    style={[styles.legendDot, { backgroundColor: theme.danger }]}
                  />
                  <ThemedText type="caption" themeColor="textSecondary">
                    No completadas
                  </ThemedText>
                </View>
                {stats.pending > 0 ? (
                  <View style={styles.legendItem}>
                    <View
                      style={[
                        styles.legendDot,
                        { backgroundColor: theme.backgroundSelected },
                      ]}
                    />
                    <ThemedText type="caption" themeColor="textSecondary">
                      {stats.pending} pendiente{stats.pending === 1 ? '' : 's'}
                    </ThemedText>
                  </View>
                ) : null}
              </View>
            </>
          )}

          {error ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Reintentar la carga de la actividad semanal"
              onPress={onRetry}
              style={styles.partialWarning}>
              <ThemedText type="caption" style={{ color: theme.warning }}>
                {error} Toca aquí para reintentar.
              </ThemedText>
            </Pressable>
          ) : isRefreshing ? (
            <ThemedText type="caption" themeColor="muted" style={styles.syncNote}>
              Actualizando…
            </ThemedText>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: Radii.xl,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  stateBox: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.four,
  },
  stateText: {
    textAlign: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: Radii.lg,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.one,
  },
  statValue: {
    fontSize: 22,
    lineHeight: 28,
  },
  statLabel: {
    textAlign: 'center',
  },
  emptyBox: {
    borderRadius: Radii.lg,
    paddingVertical: Spacing.three,
    alignItems: 'center',
  },
  chart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: Spacing.two,
    paddingTop: Spacing.one,
  },
  dayColumn: {
    flex: 1,
    alignItems: 'center',
    gap: Spacing.two,
  },
  track: {
    width: 20,
    height: BAR_HEIGHT,
    borderRadius: Radii.pill,
    borderWidth: 1,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  dayLabel: {
    minWidth: 26,
    minHeight: 22,
    paddingHorizontal: Spacing.one,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayLabelText: {
    fontWeight: 700,
    fontSize: 12,
    lineHeight: 16,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.three,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  partialWarning: {
    paddingVertical: Spacing.one,
  },
  syncNote: {
    textAlign: 'right',
  },
});
