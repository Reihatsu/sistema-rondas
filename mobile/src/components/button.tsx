import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { HitTarget, Radii, Spacing, type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'md' | 'sm';

export interface ButtonProps extends Omit<PressableProps, 'style' | 'children'> {
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  /** Contenido opcional a la izquierda del texto (por ejemplo un icono). */
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

interface ButtonTokens {
  /** `null` deja el botón sin relleno (variante fantasma). */
  bg: ThemeColor | null;
  pressedBg: ThemeColor;
  border: ThemeColor | null;
  fg: ThemeColor;
}

const VARIANT_TOKENS: Record<ButtonVariant, ButtonTokens> = {
  primary: { bg: 'accent', pressedBg: 'accentPressed', border: null, fg: 'onAccent' },
  secondary: {
    bg: 'backgroundElement',
    pressedBg: 'backgroundSelected',
    border: 'border',
    fg: 'text',
  },
  ghost: { bg: null, pressedBg: 'accentSoft', border: null, fg: 'accentText' },
  danger: {
    bg: 'dangerFill',
    pressedBg: 'dangerFillPressed',
    border: null,
    fg: 'onAccent',
  },
};

/**
 * Botón estándar de la app: una sola escala de tamaños, estados de carga y
 * variantes semánticas (primario, secundario, fantasma y peligro).
 */
export function Button({
  label,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  icon,
  style,
  accessibilityRole = 'button',
  accessibilityLabel,
  accessibilityState,
  ...rest
}: ButtonProps) {
  const theme = useTheme();
  const tokens = VARIANT_TOKENS[variant];
  const isDisabled = Boolean(disabled) || loading;
  const textColor = theme[tokens.fg];

  return (
    <Pressable
      {...rest}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading, ...accessibilityState }}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.base,
        size === 'sm' ? styles.sm : styles.md,
        {
          backgroundColor: tokens.bg
            ? theme[pressed ? tokens.pressedBg : tokens.bg]
            : 'transparent',
          borderColor: tokens.border ? theme[tokens.border] : 'transparent',
          opacity: isDisabled ? 0.6 : pressed ? 0.92 : 1,
        },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <>
          {icon}
          <ThemedText
            type="smallBold"
            style={{ color: textColor }}
            numberOfLines={1}>
            {label}
          </ThemedText>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radii.md,
  },
  md: {
    minHeight: HitTarget,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  sm: {
    minHeight: 40,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
  },
});