/**
 * Cronómetro general de la ronda.
 *
 * El valor mostrado lo calcula la pantalla combinando el tiempo del backend
 * (`elapsed_seconds`) con el tiempo transcurrido desde la última sincronización,
 * de modo que el reloj avance cada segundo sin llamar a la API.
 */

import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Fonts, Radii, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatClock } from '@/utils/datetime';

export function RoundTimer({
  elapsedSeconds,
  isPaused,
  caption,
}: {
  elapsedSeconds: number;
  isPaused: boolean;
  caption: string;
}) {
  const theme = useTheme();

  return (
    <View style={styles.container}>
      <ThemedText type="label" themeColor="textSecondary">
        CRONÓMETRO DE LA RONDA
      </ThemedText>

      <ThemedText
        accessibilityLabel={`Tiempo de ronda ${formatClock(elapsedSeconds)}`}
        style={[
          styles.clock,
          { color: isPaused ? theme.muted : theme.accentText },
        ]}>
        {formatClock(elapsedSeconds)}
      </ThemedText>

      <ThemedText type="small" themeColor="textSecondary">
        {caption}
      </ThemedText>
    </View>
  );
}

/** Banner de aviso cuando se acerca la cancelación por inactividad. */
export function InactivityWarning({
  remainingSeconds,
  timeoutMinutes,
}: {
  remainingSeconds: number;
  timeoutMinutes: number;
}) {
  const theme = useTheme();
  const urgent = remainingSeconds <= 120;
  const color = urgent ? theme.danger : theme.warning;
  const backgroundColor = urgent ? theme.dangerSoft : theme.warningSoft;
  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;
  const remainingText = `${minutes}:${String(seconds).padStart(2, '0')}`;

  return (
    <View style={[styles.warning, { borderColor: color, backgroundColor }]}>
      <ThemedText type="smallBold" style={{ color }}>
        {urgent ? 'Ronda a punto de cancelarse' : 'Aviso de inactividad'}
      </ThemedText>
      <ThemedText type="small" style={{ color }}>
        Marque un checkpoint en los próximos {remainingText} minutos o la ronda
        se cancelará automáticamente ({timeoutMinutes} min sin actividad).
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: Spacing.one,
    paddingVertical: Spacing.two,
  },
  clock: {
    fontFamily: Fonts.mono,
    fontSize: 44,
    lineHeight: 52,
    fontWeight: '700',
    letterSpacing: 1,
    fontVariant: ['tabular-nums'],
  },
  warning: {
    borderWidth: 1,
    borderRadius: Radii.md,
    padding: Spacing.three,
    gap: Spacing.one,
  },
});
