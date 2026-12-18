/**
 * Historial de rondas del guardia.
 *
 * Lista las rondas pausadas, completadas y canceladas. Las pausadas incluyen
 * un botón «Continuar ronda» que reanuda la ronda en el backend y navega a la
 * pantalla activa, donde el cronómetro y los checkpoints previos se restauran.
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
import { useFocusEffect, useRouter } from 'expo-router';

import { getErrorMessage } from '@/api/client';
import { listRoundHistory, resumeRound } from '@/api/rounds';
import type { RoundDetail } from '@/api/types';
import { Button } from '@/components/button';
import { CompanyPicker } from '@/components/company-picker';
import { OfflineQueueBanner } from '@/components/offline-queue-banner';
import { StatusBadge } from '@/components/status-badge';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ROUND_STATUS_META } from '@/constants/labels';
import { MaxContentWidth, Radii, Shadows, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/hooks/use-theme';
import { formatDateTime, formatDuration, formatTime } from '@/utils/datetime';

const PAGE_SIZE = 20;

type FilterValue = 'ALL' | 'PAUSED' | 'COMPLETED' | 'CANCELLED';
type RangeValue = '24H' | 'ALL';

const FILTERS: { value: FilterValue; label: string }[] = [
  { value: 'ALL', label: 'Todas' },
  { value: 'PAUSED', label: 'Pausadas' },
  { value: 'COMPLETED', label: 'Completadas' },
  { value: 'CANCELLED', label: 'Canceladas' },
];

const RANGES: { value: RangeValue; label: string }[] = [
  { value: '24H', label: 'Últimas 24 h' },
  { value: 'ALL', label: 'Todo' },
];

function HistoryCard({
  round,
  isResuming,
  onContinue,
}: {
  round: RoundDetail;
  isResuming: boolean;
  onContinue: (round: RoundDetail) => void;
}) {
  const theme = useTheme();
  const statusMeta = ROUND_STATUS_META[round.status];
  const isPaused = round.status === 'PAUSED';
  const borderColor =
    round.status === 'CANCELLED'
      ? theme.danger
      : isPaused || round.status === 'PENDING'
        ? theme.warning
        : round.status === 'COMPLETED'
          ? theme.success
          : theme.accent;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surfaceElevated, borderColor },
      ]}>
      <View style={styles.cardTop}>
        <StatusBadge tone={statusMeta.tone} label={statusMeta.label} />
        <ThemedText type="caption" themeColor="textSecondary">
          Ronda #{round.id}
        </ThemedText>
      </View>

      <ThemedText type="smallBold" numberOfLines={1}>
        {round.company?.name ?? 'Mi ronda'}
      </ThemedText>

      <ThemedText type="caption" themeColor="textSecondary">
        {formatDateTime(round.start_time ?? round.created_at)} ·{' '}
        {formatDuration(round.elapsed_seconds)}
      </ThemedText>

      <View style={styles.metaRow}>
        <ThemedText type="small" themeColor="textSecondary">
          {round.logs.length} checkpoints marcados
        </ThemedText>

        {isPaused && round.paused_at ? (
          <ThemedText type="small" style={{ color: theme.warning }}>
            En pausa desde {formatTime(round.paused_at)}
          </ThemedText>
        ) : null}
      </View>

      {round.cancel_reason ? (
        <ThemedText type="small" style={{ color: theme.danger }}>
          Motivo: {round.cancel_reason}
        </ThemedText>
      ) : null}

      {isPaused ? (
        <Button
          variant="primary"
          label="Continuar ronda"
          accessibilityLabel={`Continuar la ronda ${round.id}`}
          loading={isResuming}
          disabled={isResuming}
          onPress={() => onContinue(round)}
          style={styles.continueButton}
        />
      ) : null}
    </View>
  );
}

export default function RoundHistoryScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { user } = useAuth();

  /** Empresas activas asignadas; el filtro es opcional (null = todas). */
  const companies = useMemo(
    () => (user?.companies ?? []).filter((company) => company.is_active),
    [user],
  );

  const [filter, setFilter] = useState<FilterValue>('ALL');
  const [range, setRange] = useState<RangeValue>('24H');
  const [companyFilterId, setCompanyFilterId] = useState<number | null>(null);
  const [rounds, setRounds] = useState<RoundDetail[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [resumingId, setResumingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hasLoadedRef = useRef(false);
  const previousFilterRef = useRef<FilterValue>('ALL');
  const previousRangeRef = useRef<RangeValue>('24H');
  const previousCompanyRef = useRef<number | null>(null);
  /** Descarta respuestas antiguas al cambiar de empresa, periodo o estado. */
  const requestIdRef = useRef(0);

  const load = useCallback(
    async (
      mode: 'initial' | 'refresh' | 'more',
      targetPage: number,
      activeFilter: FilterValue,
      activeRange: RangeValue,
      activeCompanyId: number | null,
    ) => {
      const requestId = requestIdRef.current + 1;
      requestIdRef.current = requestId;

      if (mode === 'initial') {
        setIsLoading(true);
        setIsRefreshing(false);
        setIsLoadingMore(false);
      } else if (mode === 'refresh') {
        setIsLoading(false);
        setIsRefreshing(true);
        setIsLoadingMore(false);
      } else {
        setIsLoading(false);
        setIsRefreshing(false);
        setIsLoadingMore(true);
      }
      setError(null);

      try {
        const response = await listRoundHistory({
          page: targetPage,
          page_size: PAGE_SIZE,
          status: activeFilter === 'ALL' ? undefined : activeFilter,
          // El backend calcula `date_from = now - 24 h` para la ventana por
          // defecto; «Todo» desactiva el filtro temporal.
          last_hours: activeRange === '24H' ? 24 : undefined,
          all_time: activeRange === 'ALL' ? true : undefined,
          company_id: activeCompanyId ?? undefined,
        });

        if (requestId !== requestIdRef.current) {
          return;
        }

        setRounds((current) =>
          targetPage === 1 ? response.items : [...current, ...response.items],
        );
        setTotal(response.total);
        setPage(targetPage);
      } catch (loadError) {
        if (requestId === requestIdRef.current) {
          setError(getErrorMessage(loadError));
        }
      } finally {
        if (requestId !== requestIdRef.current) {
          return;
        }

        setIsLoading(false);
        setIsRefreshing(false);
        setIsLoadingMore(false);
        hasLoadedRef.current = true;
      }
    },
    [],
  );

  useFocusEffect(
    useCallback(() => {
      const queryChanged =
        previousFilterRef.current !== filter ||
        previousRangeRef.current !== range ||
        previousCompanyRef.current !== companyFilterId;
      previousFilterRef.current = filter;
      previousRangeRef.current = range;
      previousCompanyRef.current = companyFilterId;

      void load(
        queryChanged || !hasLoadedRef.current ? 'initial' : 'refresh',
        1,
        filter,
        range,
        companyFilterId,
      );
    }, [companyFilterId, filter, range, load]),
  );

  function goHome() {
    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace('/');
  }

  function openActiveRound() {
    router.navigate('/rondas');
  }

  async function handleContinue(round: RoundDetail) {
    if (resumingId !== null) {
      return;
    }

    setResumingId(round.id);

    try {
      await resumeRound(round.id);
      router.navigate('/rondas');
    } catch (resumeError) {
      Alert.alert(
        'No se pudo continuar la ronda',
        getErrorMessage(resumeError),
      );
    } finally {
      setResumingId(null);
    }
  }


  function renderBody() {
    if (isLoading) {
      return (
        <View style={styles.centered}>
          <ActivityIndicator color={theme.accent} size="large" />
          <ThemedText type="small" themeColor="textSecondary">
            Cargando el historial…
          </ThemedText>
        </View>
      );
    }

    return (
      <FlatList
        data={rounds}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <HistoryCard
            round={item}
            isResuming={resumingId === item.id}
            onContinue={(selected) => {
              void handleContinue(selected);
            }}
          />
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => {
              void load('refresh', 1, filter, range, companyFilterId);
            }}
            tintColor={theme.accent}
            colors={[theme.accent]}
          />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <ThemedText type="subtitle">Historial de rondas</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Por defecto se muestran las rondas de las últimas 24 horas.
              Continúe una ronda pausada con su cronómetro y checkpoints ya
              marcados.
            </ThemedText>

            {companies.length > 0 ? (
              <>
                <ThemedText type="label" themeColor="textSecondary">
                  EMPRESA
                </ThemedText>

                <CompanyPicker
                  companies={companies}
                  selectedCompanyId={companyFilterId}
                  onSelect={setCompanyFilterId}
                  title="Filtrar historial por empresa"
                  compact
                  allowAll
                  allLabel="Todas las empresas"
                />
              </>
            ) : null}

            <ThemedText type="label" themeColor="textSecondary">
              PERIODO
            </ThemedText>

            <View style={styles.filters}>
              {RANGES.map((item) => {
                const selected = range === item.value;

                return (
                  <Pressable
                    key={item.value}
                    accessibilityRole="button"
                    accessibilityLabel={`Mostrar ${item.label}`}
                    accessibilityState={{ selected }}
                    onPress={() => setRange(item.value)}
                    style={[
                      styles.filterChip,
                      {
                        backgroundColor: selected
                          ? theme.accent
                          : theme.surfaceElevated,
                        borderColor: selected ? theme.accent : theme.border,
                      },
                    ]}>
                    <ThemedText
                      type="small"
                      style={
                        selected ? { color: theme.onAccent } : undefined
                      }>
                      {item.label}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>

            <ThemedText type="label" themeColor="textSecondary">
              ESTADO
            </ThemedText>

            <View style={styles.filters}>
              {FILTERS.map((item) => {
                const selected = filter === item.value;

                return (
                  <Pressable
                    key={item.value}
                    accessibilityRole="button"
                    accessibilityLabel={`Filtrar por ${item.label}`}
                    accessibilityState={{ selected }}
                    onPress={() => setFilter(item.value)}
                    style={[
                      styles.filterChip,
                      {
                        backgroundColor: selected
                          ? theme.accent
                          : theme.surfaceElevated,
                        borderColor: selected ? theme.accent : theme.border,
                      },
                    ]}>
                    <ThemedText
                      type="small"
                      style={
                        selected ? { color: theme.onAccent } : undefined
                      }>
                      {item.label}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>

            {error ? (
              <View
                style={[
                  styles.banner,
                  {
                    borderColor: theme.danger,
                    backgroundColor: theme.dangerSoft,
                  },
                ]}>
                <ThemedText type="small" style={{ color: theme.danger }}>
                  {error}
                </ThemedText>
              </View>
            ) : null}
          </View>
        }


        ListEmptyComponent={
          <View style={styles.emptyState}>
            <ThemedText type="smallBold">
              {error
                ? 'No se pudo cargar el historial'
                : range === '24H'
                  ? 'Sin rondas en las últimas 24 horas'
                  : 'Sin rondas todavía'}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {error
                ? 'Revise su conexión y vuelva a intentarlo.'
                : range === '24H'
                  ? 'Seleccione «Todo» para consultar rondas anteriores.'
                  : 'Cuando finalice o pause una ronda aparecerá en esta lista.'}
            </ThemedText>

            {error ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Reintentar la carga del historial"
                onPress={() => {
                  void load('initial', 1, filter, range, companyFilterId);
                }}
                style={({ pressed }) => [
                  styles.retryButton,
                  {
                    borderColor: theme.accent,
                    backgroundColor: pressed ? theme.accentSoft : 'transparent',
                  },
                ]}>
                <ThemedText type="smallBold" style={{ color: theme.accentText }}>
                  Reintentar
                </ThemedText>
              </Pressable>
            ) : null}
          </View>
        }
        ListFooterComponent={
          rounds.length < total ? (
            <Button
              variant="secondary"
              label="Cargar más rondas"
              accessibilityLabel="Cargar más rondas"
              loading={isLoadingMore}
              disabled={isLoadingMore}
              onPress={() => {
                void load('more', page + 1, filter, range, companyFilterId);
              }}
              style={styles.loadMoreButton}
            />
          ) : undefined
        }
      />
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Volver"
            hitSlop={8}
            onPress={goHome}>
            <ThemedText type="smallBold" style={{ color: theme.accentText }}>
              ‹ Volver
            </ThemedText>
          </Pressable>

          <ThemedText type="label" themeColor="textSecondary">
            HISTORIAL
          </ThemedText>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ir a la ronda activa"
            hitSlop={8}
            onPress={openActiveRound}>
            <ThemedText type="smallBold" style={{ color: theme.accentText }}>
              Mi ronda
            </ThemedText>
          </Pressable>
        </View>

        <View style={styles.offlineBanner}>
          <OfflineQueueBanner />
        </View>

        {renderBody()}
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
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
  },
  offlineBanner: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.two,
  },
  header: {
    gap: Spacing.two,
    paddingBottom: Spacing.three,
  },
  filters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
    marginTop: Spacing.half,
  },
  filterChip: {
    borderWidth: 1,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
  },
  banner: {
    borderWidth: 1,
    borderRadius: Radii.md,
    padding: Spacing.two,
  },
  listContent: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.five,
    flexGrow: 1,
  },
  separator: {
    height: Spacing.two,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
    gap: Spacing.three,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.six,
    paddingHorizontal: Spacing.four,
  },
  retryButton: {
    borderWidth: 1,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    marginTop: Spacing.two,
  },
  loadMoreButton: {
    marginTop: Spacing.three,
  },
  card: {
    borderWidth: 1,
    borderRadius: Radii.lg,
    padding: Spacing.three,
    gap: Spacing.one,
    ...Shadows.card,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    marginBottom: Spacing.one,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
    marginTop: Spacing.half,
  },
  continueButton: {
    marginTop: Spacing.two,
  },
});

