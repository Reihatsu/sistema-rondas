import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import {
  Radii,
  Spacing,
  type BadgeTone,
  type ThemeColor,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
  style?: StyleProp<ViewStyle>;
}

interface ToneTokens {
  bg: ThemeColor;
  fg: ThemeColor;
}

/** Mismos tonos que `Badge` en el panel web (`neutral`, `purple`, `info`, ...). */
const TONE_TOKENS: Record<BadgeTone, ToneTokens> = {
  neutral: { bg: 'backgroundSelected', fg: 'muted' },
  purple: { bg: 'accentSoft', fg: 'accentText' },
  info: { bg: 'infoSoft', fg: 'info' },
  success: { bg: 'successSoft', fg: 'success' },
  warning: { bg: 'warningSoft', fg: 'warning' },
  danger: { bg: 'dangerSoft', fg: 'danger' },
};

/** Insignia de estado en píldora, legible en tema claro y oscuro. */
export function StatusBadge({ label, tone = 'neutral', style }: StatusBadgeProps) {
  const theme = useTheme();
  const tokens = TONE_TOKENS[tone];

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: theme[tokens.bg],
          borderColor: `${theme[tokens.fg]}33`,
        },
        style,
      ]}>
      <ThemedText
        type="label"
        style={[styles.label, { color: theme[tokens.fg] }]}
        numberOfLines={1}>
        {label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.two,
    paddingVertical: 3,
  },
  label: {
    letterSpacing: 0.3,
  },
});