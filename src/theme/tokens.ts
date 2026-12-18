/**
 * Light + dark palettes with IDENTICAL keys. Components read colours only through useTheme().
 * Brand palette inspired by AstroKarma's look (purple, mint, gold, Poppins).
 */
export const palettes = {
  light: {
    background: '#FFFFFF',
    surface: '#FFFFFF',
    surfaceAlt: '#F6FAFF',
    card: '#FFFFFF',
    cardBorder: '#C7DFFF',
    divider: '#ECEFF5',
    text: '#1A1A1A',
    textSecondary: '#333333',
    textMuted: '#6B6B76',
    primary: '#7D269F',
    primaryFill: '#7D269F',
    primaryText: '#FFFFFF',
    primarySoft: '#F2E9F5',
    primaryOnSoft: '#7D269F',
    accent: '#B4D9C6',
    accentBorder: '#8FBFA6',
    accentText: '#0E1A14',
    warning: '#F09536',
    danger: '#E5372C',
    dangerSoft: '#FDE8E8',
    success: '#2E9E55',
    tabBar: '#FFFFFF',
    tabActiveBg: '#F2E9F5',
    tabActiveFg: '#7D269F',
    tabInactive: '#8A8A95',
    radarRing: '#D6BAE0',
    radarSweep: 'rgba(125, 38, 159, 0.30)',
    inputBg: '#F6FAFF',
    overlay: 'rgba(10, 10, 18, 0.45)',
    shadow: '#000000',
  },
  dark: {
    background: '#120E1A',
    surface: '#1A1625',
    surfaceAlt: '#221B30',
    card: '#1A1625',
    cardBorder: '#2C2040',
    divider: '#2A2238',
    text: '#F2EEF7',
    textSecondary: '#D9D2E3',
    textMuted: '#9B93A8',
    primary: '#D8B4FE',
    primaryFill: '#792983',
    primaryText: '#FFFFFF',
    primarySoft: '#2C2040',
    primaryOnSoft: '#D8B4FE',
    accent: '#B4D9C6',
    accentBorder: '#8FBFA6',
    accentText: '#0E1A14',
    warning: '#F5A85C',
    danger: '#FF6B61',
    dangerSoft: '#3A1A22',
    success: '#4CD27A',
    tabBar: '#1A1625',
    tabActiveBg: '#2C2040',
    tabActiveFg: '#D8B4FE',
    tabInactive: '#8D849C',
    radarRing: '#3A2D52',
    radarSweep: 'rgba(216, 180, 254, 0.28)',
    inputBg: '#221B30',
    overlay: 'rgba(0, 0, 0, 0.6)',
    shadow: '#000000',
  },
} as const;

export type Palette = {[K in keyof typeof palettes.light]: string};
export type Scheme = keyof typeof palettes;

/** In-call screen: always dark regardless of scheme. */
export const callColors = {
  background: '#0A0812',
  surface: '#1A1625',
  surfaceAlt: '#2C2040',
  border: '#792983',
  control: 'rgba(255, 255, 255, 0.15)',
  text: '#FFFFFF',
  textMuted: 'rgba(255, 255, 255, 0.75)',
  accent: '#D8B4FE',
  danger: '#FF3B30',
  success: '#34C759',
  mint: '#B4D9C6',
} as const;

export const fonts = {
  regular: 'Poppins-Regular',
  medium: 'Poppins-Medium',
  semiBold: 'Poppins-SemiBold',
  bold: 'Poppins-Bold',
} as const;

export const radii = {chip: 8, button: 12, card: 16, sheet: 24, pill: 999} as const;
export const spacing = {xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24} as const;
