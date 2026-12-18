/**
 * Barra de navegación inferior de la aplicación.
 *
 * Sustituye a la barra por defecto de Expo Router para conseguir un aspecto
 * moderno acorde a la identidad morada:
 *
 * - Cuatro pestañas con icono y etiqueta; la activa se resalta con el color de
 *   marca y una cápsula suave.
 * - En el centro (solo para guardias) un botón para escanear: abre el escáner
 *   de la ronda activa o lleva al módulo de rondas si no hay ninguna.
 * - Los roles administrativos ven Puntos de control en lugar de Rondas, porque
 *   la ronda activa y su escáner son exclusivos del rol `GUARD`.
 */

import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { useState, type ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { getActiveRound } from '@/api/rounds';
import { ThemedText } from '@/components/themed-text';
import { Radii, Shadows, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/hooks/use-theme';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

interface TabMeta {
  label: string;
  icon: IoniconName;
  activeIcon: IoniconName;
}

/** Icono y etiqueta de cada pestaña (el nombre coincide con el archivo de ruta). */
const TAB_META: Record<string, TabMeta> = {
  index: { label: 'Inicio', icon: 'home-outline', activeIcon: 'home' },
  tareas: { label: 'Tareas', icon: 'checkbox-outline', activeIcon: 'checkbox' },
  rondas: {
    label: 'Rondas',
    icon: 'shield-checkmark-outline',
    activeIcon: 'shield-checkmark',
  },
  puntos: { label: 'Puntos', icon: 'location-outline', activeIcon: 'location' },
  perfil: { label: 'Perfil', icon: 'person-outline', activeIcon: 'person' },
};

/** Orden de las pestañas del guardia (con el botón central en medio). */
const GUARD_ORDER = ['index', 'tareas', 'rondas', 'perfil'] as const;
/** Orden de las pestañas del resto de roles. */
const STAFF_ORDER = ['index', 'tareas', 'puntos', 'perfil'] as const;

/** Botón central para escanear la ronda activa o ir al módulo de rondas. */
function ScanFab() {
  const theme = useTheme();
  const router = useRouter();
  const [isBusy, setIsBusy] = useState(false);

  async function handlePress() {
    if (isBusy) {
      return;
    }

    setIsBusy(true);

    try {
      const active = await getActiveRound();

      if (active && active.status !== 'CANCELLED') {
        const pointType = active.company?.point_type ?? 'QR';

        // En NFC la lectura es pasiva dentro de la pantalla de la ronda.
        if (pointType === 'NFC') {
          router.navigate('/rondas');
          return;
        }

        router.push({
          pathname: '/scan',
          params: {
            roundId: String(active.id),
            from: 'home',
            pointType: 'QR',
          },
        });
        return;
      }
    } catch {
      // Sin conexión o error puntual: la pantalla de rondas muestra el detalle.
    } finally {
      setIsBusy(false);
    }

    router.navigate('/rondas');
  }

  return (
    <View style={styles.fabSlot}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Escanear el checkpoint de la ronda"
        accessibilityState={{ busy: isBusy, disabled: isBusy }}
        disabled={isBusy}
        onPress={() => {
          void handlePress();
        }}
        style={({ pressed }) => [
          styles.fab,
          {
            backgroundColor: pressed ? theme.accentPressed : theme.accent,
            opacity: isBusy ? 0.85 : 1,
          },
          Shadows.floating,
        ]}>
        {isBusy ? (
          <ActivityIndicator color={theme.onAccent} />
        ) : (
          <Ionicons name="qr-code-outline" size={26} color={theme.onAccent} />
        )}
      </Pressable>
    </View>
  );
}

export function AppTabBar({
  state,
  emitter,
  navigateToTab,
  insets,
}: BottomTabBarProps) {
  const theme = useTheme();
  const { user } = useAuth();
  const isGuard = user?.role === 'GUARD';
  const order = isGuard ? GUARD_ORDER : STAFF_ORDER;

  const visibleRoutes = order.flatMap((name) => {
    const route = state.routes.find((item) => item.name === name);
    return route && TAB_META[name] ? [route] : [];
  });
  const focusedKey = state.routes[state.index]?.key;

  // Las dos primeras pestañas van a la izquierda del botón central y el resto
  // a la derecha, igual que en la referencia de diseño.
  const leftRoutes = visibleRoutes.slice(0, 2);
  const rightRoutes = visibleRoutes.slice(2);

  function renderTab(route: (typeof visibleRoutes)[number]) {
    const meta = TAB_META[route.name];
    const isFocused = route.key === focusedKey;

    return (
      <Pressable
        key={route.key}
        accessibilityRole="tab"
        accessibilityLabel={meta.label}
        accessibilityState={{ selected: isFocused }}
        onPress={() => {
          const event = emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });

          if (!isFocused && !event.defaultPrevented) {
            navigateToTab(route.key);
          }
        }}
        onLongPress={() => {
          emitter.emit({ type: 'tabLongPress', target: route.key });
        }}
        style={({ pressed }) => [styles.tab, { opacity: pressed ? 0.65 : 1 }]}>
        <View
          style={[
            styles.iconWrap,
            isFocused && { backgroundColor: theme.accentSoft },
          ]}>
          <Ionicons
            name={isFocused ? meta.activeIcon : meta.icon}
            size={21}
            color={isFocused ? theme.accentText : theme.muted}
          />
        </View>
        <ThemedText
          type="caption"
          numberOfLines={1}
          style={[
            styles.tabLabel,
            { color: isFocused ? theme.accentText : theme.muted },
          ]}>
          {meta.label}
        </ThemedText>
      </Pressable>
    );
  }

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.surfaceElevated,
          borderTopColor: theme.border,
          paddingBottom: Math.max(insets?.bottom ?? 0, Spacing.two),
        },
        Shadows.card,
      ]}>
      <View style={styles.row}>
        {leftRoutes.map(renderTab)}
        {isGuard ? <ScanFab /> : null}
        {rightRoutes.map(renderTab)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderTopWidth: 1,
    paddingTop: Spacing.one,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: Spacing.two,
  },
  tab: {
    flex: 1,
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: Spacing.one,
  },
  iconWrap: {
    width: 44,
    height: 30,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: 600,
  },
  fabSlot: {
    width: 68,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: Spacing.one,
  },
  fab: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
