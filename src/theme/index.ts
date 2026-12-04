import { Platform, useColorScheme } from 'react-native';

// Accent is a calm green, the usual "on its way" colour in delivery apps.
const palette = {
  ink: '#0F1222',
  slate900: '#161A2E',
  slate800: '#20253D',
  slate700: '#2C3250',
  slate500: '#6B7194',
  slate400: '#8D93B4',
  slate200: '#DCDFEC',
  slate100: '#ECEEF6',
  slate50: '#F6F7FB',
  white: '#FFFFFF',
  brand600: '#0F9D7A',
  brand500: '#14B58D',
  brand400: '#3CD3AB',
  brand100: '#DDF6EE',
  brand900: '#0E3B32',
  green500: '#1DB37A',
  amber500: '#F2A93B',
  red500: '#E5484D',
  red100: '#FDECEC',
  red900: '#3B1517',
};

export interface Theme {
  dark: boolean;
  color: {
    background: string;
    surface: string;
    surfaceRaised: string;
    border: string;
    text: string;
    textMuted: string;
    textFaint: string;
    accent: string;
    accentPressed: string;
    accentSoft: string;
    onAccent: string;
    route: string;
    routeDone: string;
    codeBackground: string;
    success: string;
    warning: string;
    danger: string;
    dangerSoft: string;
  };
  space: (n: number) => number;
  radius: { sm: number; md: number; lg: number; xl: number; pill: number };
  font: {
    title: { fontSize: number; fontWeight: '700'; letterSpacing: number };
    heading: { fontSize: number; fontWeight: '600' };
    body: { fontSize: number; lineHeight: number };
    small: { fontSize: number; lineHeight: number };
    mono: { fontFamily: string; fontSize: number; lineHeight: number };
  };
}

const shared = {
  space: (n: number) => n * 4,
  radius: { sm: 8, md: 12, lg: 18, xl: 24, pill: 999 },
  font: {
    title: { fontSize: 28, fontWeight: '700' as const, letterSpacing: -0.4 },
    heading: { fontSize: 17, fontWeight: '600' as const },
    body: { fontSize: 16, lineHeight: 23 },
    small: { fontSize: 13, lineHeight: 18 },
    mono: {
      fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' }),
      fontSize: 13.5,
      lineHeight: 20,
    },
  },
};

export const lightTheme: Theme = {
  dark: false,
  color: {
    background: palette.slate50,
    surface: palette.white,
    surfaceRaised: palette.white,
    border: palette.slate200,
    text: palette.ink,
    textMuted: palette.slate500,
    textFaint: palette.slate400,
    accent: palette.brand600,
    accentPressed: palette.brand500,
    accentSoft: palette.brand100,
    onAccent: palette.white,
    route: palette.brand600,
    routeDone: palette.slate400,
    codeBackground: palette.slate100,
    success: palette.green500,
    warning: palette.amber500,
    danger: palette.red500,
    dangerSoft: palette.red100,
  },
  ...shared,
};

export const darkTheme: Theme = {
  dark: true,
  color: {
    background: palette.ink,
    surface: palette.slate900,
    surfaceRaised: palette.slate800,
    border: palette.slate700,
    text: '#F3F4FA',
    textMuted: palette.slate400,
    textFaint: palette.slate500,
    accent: palette.brand500,
    accentPressed: palette.brand400,
    accentSoft: palette.brand900,
    onAccent: palette.white,
    route: palette.brand400,
    routeDone: palette.slate700,
    codeBackground: '#0A0C18',
    success: palette.green500,
    warning: palette.amber500,
    danger: '#FF6369',
    dangerSoft: palette.red900,
  },
  ...shared,
};

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? darkTheme : lightTheme;
}
