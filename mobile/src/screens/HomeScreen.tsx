/**
 * Pantalla de inicio del área autenticada.
 *
 * Es un panel compacto y modular: saludo con acceso al perfil, actividad
 * semanal de tareas para guardias, tarjeta de ronda (activa o para iniciar),
 * empresas asignadas del resto de roles y accesos rápidos a los módulos. La
 * cuenta y el cierre de sesión viven en la pestaña Perfil; los módulos nuevos
 * se añaden como pestañas o tarjetas sin alargar esta pantalla.
 */

import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
} from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getErrorMessage } from '@/api/client';
import { getActiveRound, startNewRound } from '@/api/rounds';
import { Button } from '@/components/button';
import { CompanyPicker } from '@/components/company-picker';
import { OfflineQueueBanner } from '@/components/offline-queue-banner';
import { StatusBadge } from '@/components/status-badge';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { WeeklyTaskChart } from '@/components/weekly-task-chart';
import { POINT_TYPE_META, ROLE_LABELS } from '@/constants/labels';
import { MaxContentWidth, Radii, Shadows, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/hooks/use-theme';
import { useWeeklyTasks } from '@/hooks/use-weekly-tasks';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

interface QuickAction {
  label: string;
  caption: string;
  icon: IoniconName;
  onPress: () => void;
}

/** Saludo según la hora local del dispositivo. */
function getGreeting(): string {
  const hour = new Date().getHours();

  if (hour < 12) {
    return 'Buenos días';
  }
  if (hour < 20) {
    return 'Buenas tardes';
  }
  return 'Buenas noches';
}

/** Iniciales del nombre para el avatar circular. */
function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? 'G';
  const second = parts[1]?.[0] ?? '';

  return `${first}${second}`.toUpperCase();
}

function QuickActionTile({ action }: { action: QuickAction }) {
  const theme = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={action.label}
      onPress={action.onPress}
      style={({ pressed }) => [
        styles.actionTile,
        {
          backgroundColor: pressed
            ? theme.backgroundSelected
            : theme.surfaceElevated,
          borderColor: theme.border,
        },
        Shadows.card,
      ]}>
      <View style={[styles.actionIcon, { backgroundColor: theme.accentSoft }]}>
        <Ionicons name={action.icon} size={20} color={theme.accentText} />
      </View>
      <ThemedText type="smallBold" numberOfLines={1}>
        {action.label}
      </ThemedText>
      <ThemedText type="caption" themeColor="textSecondary" numberOfLines={2}>
        {action.caption}
      </ThemedText>
    </Pressable>
  );
}

export default function HomeScreen() {
  const { user } = useAuth();
  const theme = useTheme();
  const router = useRouter();
  const [isStartingRound, setIsStartingRound] = useState(false);
  const [hasActiveRound, setHasActiveRound] = useState(false);
  const [selectedCompanyId, setSelectedCompanyId] = useState<number | null>(
    null,
  );

  const displayName = user?.name ?? 'Guardia';
  const firstName = displayName.split(' ')[0];
  const role = user?.role;
  const isGuard = role === 'GUARD';
  const canCompleteTasks = role === 'ADMIN' || role === 'SUPERVISOR';
  const weekly = useWeeklyTasks(isGuard);

  /** Empresas activas asignadas al usuario; una ronda usa solo una. */
  const companies = useMemo(
    () => (user?.companies ?? []).filter((company) => company.is_active),
    [user],
  );

  // La selección debe apuntar siempre a una empresa vigente del usuario.
  useEffect(() => {
    setSelectedCompanyId((current) => {
      if (
        current !== null &&
        companies.some((company) => company.id === current)
      ) {
        return current;
      }

      return companies[0]?.id ?? null;
    });
  }, [companies]);

  // Con una ronda abierta la empresa queda fijada por esa ronda. Al volver a
  // la pestaña se consulta de nuevo para reflejar si se completó o canceló.
  useFocusEffect(
    useCallback(() => {
      let isCurrent = true;

      if (!isGuard) {
        setHasActiveRound(false);
        return () => {
          isCurrent = false;
        };
      }

      getActiveRound()
        .then((active) => {
          if (!isCurrent) {
            return;
          }

          const isOpen = Boolean(active && active.status !== 'CANCELLED');
          setHasActiveRound(isOpen);

          if (isOpen && active) {
            setSelectedCompanyId((current) =>
              companies.some((company) => company.id === active.company_id)
                ? active.company_id
                : current,
            );
          }
        })
        .catch(() => {
          // Sin conexión se conserva el último estado conocido; iniciar una
          // ronda sigue validando el conflicto contra el backend.
        });

      return () => {
        isCurrent = false;
      };
    }, [companies, isGuard]),
  );

  /**
   * Crea una ronda nueva desde el servidor y abre el flujo que corresponde.
   *
   * Las empresas QR abren el escáner; las empresas NFC van directamente a la
   * pantalla de la ronda, donde el lector pasivo se activa solo. Antes de crear
   * se consulta la ronda activa: si existe, se evita el `409` del backend y se
   * ofrece continuarla para no dejar una ronda huérfana.
   */
  async function handleStartNewRound() {
    if (!isGuard || isStartingRound || companies.length === 0) {
      return;
    }

    setIsStartingRound(true);

    try {
      const active = await getActiveRound();

      if (active && active.status !== 'CANCELLED') {
        const isPaused = active.status === 'PAUSED';

        Alert.alert(
          isPaused ? 'Tiene una ronda pausada' : 'Ya tiene una ronda en curso',
          isPaused
            ? 'Reanude su ronda pausada para continuar el cronómetro y los checkpoints ya marcados.'
            : 'Continue la ronda actual antes de iniciar una nueva.',
          [
            { text: 'Cancelar', style: 'cancel' },
            {
              text: 'Ver mi ronda',
              onPress: () => {
                router.navigate('/rondas');
              },
            },
          ],
        );
        return;
      }

      const created = await startNewRound(selectedCompanyId ?? undefined);
      const createdPointType =
        created.company?.point_type ??
        companies.find((company) => company.id === created.company_id)
          ?.point_type ??
        'QR';

      // NFC se lee de forma pasiva en la pantalla de la ronda: no se abre una
      // pantalla intermedia ni se muestra un botón para leer la etiqueta.
      if (createdPointType === 'NFC') {
        router.navigate('/rondas');
        return;
      }

      router.push({
        pathname: '/scan',
        params: {
          roundId: String(created.id),
          from: 'home',
          pointType: 'QR',
        },
      });
    } catch (startError) {
      const message = getErrorMessage(startError);

      // Carrera entre dos dispositivos: el backend rechaza la segunda ronda
      // con 409 y se ofrece abrir la que ya está abierta.
      if (/ya tiene una ronda/i.test(message)) {
        Alert.alert('Ronda en curso', message, [
          { text: 'Cancelar', style: 'cancel' },
          {
            text: 'Ver mi ronda',
            onPress: () => {
              router.navigate('/rondas');
            },
          },
        ]);
      } else {
        Alert.alert('No se pudo iniciar la ronda', message);
      }
    } finally {
      setIsStartingRound(false);
    }
  }

  const quickActions: QuickAction[] = useMemo(() => {
    if (isGuard) {
      return [
        {
          label: 'Mis tareas',
          caption: 'Parte del día y pendientes',
          icon: 'checkbox-outline',
          onPress: () => {
            router.navigate('/tareas');
          },
        },
        {
          label: 'Historial',
          caption: 'Rondas anteriores',
          icon: 'time-outline',
          onPress: () => {
            router.push('/historial' as Href);
          },
        },
      ];
    }

    return [
      {
        label: 'Tareas',
        caption: 'Seguimiento diario',
        icon: 'checkbox-outline',
        onPress: () => {
          router.navigate('/tareas');
        },
      },
      {
        label: 'Puntos',
        caption: 'Ubicaciones y etiquetas NFC',
        icon: 'location-outline',
        onPress: () => {
          router.navigate('/puntos' as Href);
        },
      },
    ];
  }, [isGuard, router]);

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}>
          <View style={styles.header}>
            <View style={styles.headerText}>
              <ThemedText type="small" themeColor="textSecondary">
                {getGreeting()}
              </ThemedText>
              <ThemedText type="subtitle">Hola, {firstName}</ThemedText>
              {user ? (
                <ThemedText type="caption" themeColor="textSecondary">
                  {ROLE_LABELS[user.role] ?? user.role}
                </ThemedText>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Abrir mi perfil"
              onPress={() => {
                router.navigate('/perfil' as Href);
              }}
              style={({ pressed }) => [
                styles.avatar,
                {
                  backgroundColor: theme.accentSoft,
                  borderColor: theme.border,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}>
              <ThemedText type="heading" style={{ color: theme.accentText }}>
                {getInitials(displayName)}
              </ThemedText>
            </Pressable>
          </View>

          <OfflineQueueBanner />

          {isGuard ? (
            <WeeklyTaskChart
              stats={weekly.stats}
              isLoading={weekly.isLoading}
              isRefreshing={weekly.isRefreshing}
              error={weekly.error}
              onRetry={weekly.reload}
            />
          ) : null}

          {isGuard ? (
            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.border,
                },
                Shadows.card,
              ]}>
              <View style={styles.cardHeader}>
                <View
                  style={[
                    styles.cardIcon,
                    {
                      backgroundColor: hasActiveRound
                        ? theme.infoSoft
                        : theme.accentSoft,
                    },
                  ]}>
                  <Ionicons
                    name={
                      hasActiveRound
                        ? 'timer-outline'
                        : 'shield-checkmark-outline'
                    }
                    size={20}
                    color={hasActiveRound ? theme.info : theme.accentText}
                  />
                </View>
                <View style={styles.cardTitleGroup}>
                  <ThemedText type="heading">
                    {hasActiveRound ? 'Ronda en curso' : 'Nueva ronda'}
                  </ThemedText>
                  <ThemedText type="caption" themeColor="textSecondary">
                    {hasActiveRound
                      ? 'Tiene una ronda abierta. Continúela para registrar sus checkpoints.'
                      : 'Inicie una ronda y escanee los checkpoints de su empresa.'}
                  </ThemedText>
                </View>
                {hasActiveRound ? (
                  <StatusBadge tone="info" label="Activa" />
                ) : null}
              </View>

              {hasActiveRound ? (
                <Button
                  variant="primary"
                  label="Ver mi ronda"
                  onPress={() => {
                    router.navigate('/rondas');
                  }}
                />
              ) : (
                <>
                  {companies.length > 1 ? (
                    <CompanyPicker
                      companies={companies}
                      selectedCompanyId={selectedCompanyId}
                      onSelect={setSelectedCompanyId}
                      disabled={isStartingRound}
                      title="Empresa de la ronda"
                    />
                  ) : companies.length === 1 ? (
                    <View style={styles.companyRow}>
                      <ThemedText type="caption" themeColor="textSecondary">
                        Empresa
                      </ThemedText>
                      <ThemedText
                        type="smallBold"
                        numberOfLines={1}
                        style={styles.companyName}>
                        {companies[0]?.name}
                      </ThemedText>
                    </View>
                  ) : (
                    <ThemedText type="small" themeColor="textSecondary">
                      No tiene empresas activas asignadas. Solicite al
                      administrador que le asigne una empresa con puntos de
                      control para poder iniciar rondas.
                    </ThemedText>
                  )}
                  <Button
                    variant="primary"
                    label="Iniciar nueva ronda"
                    loading={isStartingRound}
                    disabled={isStartingRound || companies.length === 0}
                    onPress={() => {
                      void handleStartNewRound();
                    }}
                  />
                </>
              )}
            </View>
          ) : (
            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.border,
                },
                Shadows.card,
              ]}>
              <View style={styles.cardHeader}>
                <View
                  style={[
                    styles.cardIcon,
                    { backgroundColor: theme.accentSoft },
                  ]}>
                  <Ionicons
                    name="business-outline"
                    size={20}
                    color={theme.accentText}
                  />
                </View>
                <View style={styles.cardTitleGroup}>
                  <ThemedText type="heading">Empresas asignadas</ThemedText>
                  <ThemedText type="caption" themeColor="textSecondary">
                    {canCompleteTasks
                      ? 'Consulte el parte diario y complete las tareas pendientes.'
                      : 'Consulte el cumplimiento de las tareas de sus empresas.'}
                  </ThemedText>
                </View>
              </View>

              {companies.length === 0 ? (
                <ThemedText type="small" themeColor="textSecondary">
                  No tiene empresas activas asignadas. Solicite al administrador
                  que le asigne una empresa.
                </ThemedText>
              ) : (
                <View style={styles.companyList}>
                  {companies.map((company) => {
                    const pointMeta = POINT_TYPE_META[company.point_type];

                    return (
                      <View
                        key={company.id}
                        style={[
                          styles.companyListRow,
                          {
                            borderColor: theme.border,
                            backgroundColor: theme.backgroundElement,
                          },
                        ]}>
                        <ThemedText
                          type="smallBold"
                          numberOfLines={1}
                          style={styles.companyName}>
                          {company.name}
                        </ThemedText>
                        <StatusBadge
                          tone={pointMeta?.tone ?? 'info'}
                          label={pointMeta?.shortLabel ?? company.point_type}
                        />
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          <View style={styles.section}>
            <ThemedText type="label" themeColor="textSecondary">
              ACCESOS RÁPIDOS
            </ThemedText>
            <View style={styles.actionsGrid}>
              {quickActions.map((action) => (
                <QuickActionTile key={action.label} action={action} />
              ))}
            </View>
          </View>

          <ThemedText
            type="caption"
            themeColor="muted"
            style={styles.footer}>
            Sistema de Rondas · Cliente móvil
          </ThemedText>
        </ScrollView>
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
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.five,
    gap: Spacing.three,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  headerText: {
    flex: 1,
    gap: Spacing.half,
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    borderWidth: 1,
    borderRadius: Radii.xl,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  cardIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitleGroup: {
    flex: 1,
    gap: 2,
  },
  companyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  companyName: {
    flexShrink: 1,
  },
  companyList: {
    gap: Spacing.two,
  },
  companyListRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    minHeight: 44,
  },
  section: {
    gap: Spacing.two,
  },
  actionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.three,
  },
  actionTile: {
    flexGrow: 1,
    flexBasis: '46%',
    minHeight: 104,
    borderWidth: 1,
    borderRadius: Radii.xl,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  actionIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    textAlign: 'center',
    paddingTop: Spacing.two,
  },
});


