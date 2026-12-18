/**
 * Tokens de diseño de la app móvil.
 *
 * La paleta sigue la identidad del panel web (morado corporativo) y expone
 * colores semánticos en lugar de literales para que las pantallas se lean
 * igual de bien de día y de noche. Todas las claves deben existir en `light`
 * y en `dark`: `ThemeColor` es la intersección de ambas.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    /* Texto */
    text: '#1F1A1E',
    textSecondary: '#5C565F',
    muted: '#746E78',
    /* Superficies */
    background: '#FFFFFF',
    backgroundElement: '#F5F0F3',
    backgroundSelected: '#E7DEE4',
    surfaceElevated: '#FFFFFF',
    border: '#DFD5DC',
    overlay: 'rgba(18, 12, 16, 0.55)',
    /* Marca (morado web) */
    accent: '#875A7B',
    accentPressed: '#714B67',
    accentSoft: '#F3EAF0',
    accentText: '#714B67',
    onAccent: '#FFFFFF',
    /* Estados */
    success: '#15803D',
    successSoft: '#DCFCE7',
    warning: '#B45309',
    warningSoft: '#FEF3C7',
    danger: '#D93025',
    dangerSoft: '#FEE2E2',
    dangerFill: '#D93025',
    dangerFillPressed: '#B3241B',
    info: '#1D6FD1',
    infoSoft: '#DBEAFE',
    nfc: '#6B4EFF',
    nfcSoft: '#EDE9FE',
  },
  dark: {
    /* Texto */
    text: '#F4F0F2',
    textSecondary: '#B9B1B8',
    muted: '#948C94',
    /* Superficies */
    background: '#100E11',
    backgroundElement: '#1B171B',
    backgroundSelected: '#2A2429',
    surfaceElevated: '#221D21',
    border: '#39313A',
    overlay: 'rgba(4, 3, 4, 0.72)',
    /* Marca (morado web) */
    accent: '#875A7B',
    accentPressed: '#9C6F90',
    accentSoft: '#332631',
    accentText: '#D9B3CA',
    onAccent: '#FFFFFF',
    /* Estados */
    success: '#4CC38A',
    successSoft: '#15352A',
    warning: '#F0B24A',
    warningSoft: '#3B2C12',
    danger: '#F26D63',
    dangerSoft: '#3C1C19',
    dangerFill: '#C53030',
    dangerFillPressed: '#A82626',
    info: '#6FB1F5',
    infoSoft: '#152C46',
    nfc: '#A78BFA',
    nfcSoft: '#2B2246',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

/** Tonos de insignia compartidos con el panel web (`frontend/src/components/ui.jsx`). */
export type BadgeTone = 'neutral' | 'purple' | 'info' | 'success' | 'warning' | 'danger';

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/** Radios de esquina reutilizables (botones y tarjetas comparten escala). */
export const Radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  pill: 999,
} as const;

/** Altura mínima táctil recomendada por las guías de accesibilidad. */
export const HitTarget = 48;

/**
 * Sombras discretas para tarjetas y elementos flotantes. En Android se usa
 * `elevation`; en iOS/web las propiedades `shadow*`.
 */
export const Shadows = {
  card: {
    shadowColor: '#1F1A1E',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  floating: {
    shadowColor: '#1F1A1E',
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
