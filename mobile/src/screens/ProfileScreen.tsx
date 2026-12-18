/**
 * Pantalla de perfil del usuario autenticado.
 *
 * Reúne la información de la cuenta, los accesos que no tienen pestaña propia
 * (historial de rondas y puntos de control según el rol) y el cierre de sesión.
 * Al cerrar sesión, el guard de `AppNavigator` devuelve a la pantalla de login.
 */

import { Ionicons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { StatusBadge } from '@/components/status-badge';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ROLE_LABELS } from '@/constants/labels';
import { MaxContentWidth, Radii, Shadows, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/hooks/use-theme';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? 'G';
  const second = parts[1]?.[0] ?? '';

  return `${first}${second}`.toUpperCase();
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText type="smallBold" numberOfLines={2} style={styles.infoValue}>
        {value}
      </ThemedText>
    </View>
  );
}

function MenuRow({
  icon,
  label,
  caption,
  onPress,
}: {
  icon: IoniconName;
  label: string;
  caption: string;
  onPress: () => void;
}) {
  const theme = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.menuRow,
        {
          backgroundColor: pressed
            ? theme.backgroundSelected
            : theme.surfaceElevated,
          borderColor: theme.border,
        },
        Shadows.card,
      ]}>
      <View style={[styles.menuIcon, { backgroundColor: theme.accentSoft }]}>
        <Ionicons name={icon} size={20} color={theme.accentText} />
      </View>
      <View style={styles.menuText}>
        <ThemedText type="smallBold">{label}</ThemedText>
        <ThemedText type="caption" themeColor="textSecondary">
          {caption}
        </ThemedText>
      </View>
      <Ionicons name="chevron-forward" size={18} color={theme.muted} />
    </Pressable>
  );
}

export default function ProfileScreen() {
  const { user, logout } = useAuth();
  const theme = useTheme();
  const router = useRouter();
  const [isSigningOut, setIsSigningOut] = useState(false);

  const displayName = user?.name ?? 'Guardia';
  const role = user?.role;
  const isGuard = role === 'GUARD';
  const canViewCheckpoints =
    role === 'ADMIN' || role === 'SUPERVISOR' || role === 'COMPANY_USER';
  const companies = user?.companies ?? [];

  async function handleLogout() {
    setIsSigningOut(true);

    try {
      await logout();
    } finally {
      setIsSigningOut(false);
    }
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}>
          <View style={styles.header}>
            <ThemedText type="label" style={{ color: theme.accentText }}>
              MI CUENTA
            </ThemedText>
            <ThemedText type="subtitle">Perfil</ThemedText>
          </View>

          <View
            style={[
              styles.card,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
              },
              Shadows.card,
            ]}>
            <View style={styles.identity}>
              <View
                style={[
                  styles.avatar,
                  { backgroundColor: theme.accentSoft, borderColor: theme.border },
                ]}>
                <ThemedText type="subtitle" style={{ color: theme.accentText }}>
                  {getInitials(displayName)}
                </ThemedText>
              </View>
              <View style={styles.identityText}>
                <ThemedText type="heading" numberOfLines={2}>
                  {displayName}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  {user?.email ?? 'Sin datos del usuario'}
                </ThemedText>
                {role ? (
                  <StatusBadge tone="purple" label={ROLE_LABELS[role] ?? role} />
                ) : null}
              </View>
            </View>
          </View>

          <View
            style={[
              styles.card,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
              },
            ]}>
            <ThemedText type="label" themeColor="textSecondary">
              DATOS DE LA CUENTA
            </ThemedText>
            <InfoRow label="Nombre" value={displayName} />
            <InfoRow label="Correo" value={user?.email ?? 'No disponible'} />
            <InfoRow
              label="Rol"
              value={user && role ? (ROLE_LABELS[role] ?? role) : 'No disponible'}
            />
            <InfoRow
              label={companies.length === 1 ? 'Empresa' : 'Empresas'}
              value={
                companies.length > 0
                  ? companies.map((company) => company.name).join(', ')
                  : 'Sin empresas asignadas'
              }
            />
          </View>

          <View style={styles.menu}>
            {isGuard ? (
              <MenuRow
                icon="time-outline"
                label="Historial de rondas"
                caption="Rondas completadas, canceladas o pausadas"
                onPress={() => {
                  router.push('/historial' as Href);
                }}
              />
            ) : null}
            {canViewCheckpoints ? (
              <MenuRow
                icon="location-outline"
                label="Puntos de control"
                caption="Ubicaciones, códigos QR y etiquetas NFC"
                onPress={() => {
                  router.navigate('/puntos' as Href);
                }}
              />
            ) : null}
          </View>

          <View
            style={[
              styles.card,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
              },
            ]}>
            <ThemedText type="label" themeColor="textSecondary">
              SESIÓN PROTEGIDA
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              El token JWT se guarda en el dispositivo y se envía automáticamente
              en cada petición a la API.
            </ThemedText>
          </View>

          <Button
            variant="danger"
            label="Cerrar sesión"
            loading={isSigningOut}
            disabled={isSigningOut}
            onPress={() => {
              void handleLogout();
            }}
          />

          <ThemedText type="caption" themeColor="muted" style={styles.footer}>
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
    gap: Spacing.one,
  },
  card: {
    borderWidth: 1,
    borderRadius: Radii.xl,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityText: {
    flex: 1,
    gap: Spacing.one,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.three,
  },
  infoValue: {
    flexShrink: 1,
    textAlign: 'right',
  },
  menu: {
    gap: Spacing.two,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderWidth: 1,
    borderRadius: Radii.xl,
    padding: Spacing.three,
    minHeight: 64,
  },
  menuIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuText: {
    flex: 1,
    gap: 2,
  },
  footer: {
    textAlign: 'center',
    paddingTop: Spacing.two,
  },
});

