import { Platform, StyleSheet } from 'react-native'

// ── Palettes ─────────────────────────────────────────────────────────────────
export const DARK_COLORS = {
  bg: '#090e17',
  bgSecondary: '#0d1524',
  card: '#121c2e',
  cardHover: '#16233b',
  cardBorder: '#1c2d4a',
  cardBorderActive: '#25406b',

  // Brand Colors
  primary: '#10b981', // Emerald green
  primaryDark: '#059669',
  primaryLight: '#34d399',
  primaryGlow: 'rgba(16, 185, 129, 0.18)',

  solar: '#f59e0b', // Amber
  solarGlow: 'rgba(245, 158, 11, 0.2)',

  temp: '#f97316', // Orange
  tempGlow: 'rgba(249, 115, 22, 0.18)',

  humidity: '#0284c7', // Sky blue
  humidityGlow: 'rgba(2, 132, 199, 0.18)',

  moisture: '#10b981', // Green
  weight: '#8b5cf6', // Violet
  weightGlow: 'rgba(139, 92, 246, 0.18)',

  // Status colors
  success: '#10b981',
  warning: '#f59e0b',
  danger: '#ef4444',
  info: '#3b82f6',

  // Text
  textPrimary: '#f8fafc',
  textSecondary: '#94a3b8',
  textMuted: '#64748b',
  textInverse: '#090e17',

  // Bottom Nav
  navBg: 'rgba(13, 21, 36, 0.95)',
  navBorder: '#1c2d4a',
  navActive: '#10b981',
  navInactive: '#64748b',

  // Semantic extras (used for readable text / surfaces in both themes)
  dangerText: '#fca5a5',
  infoText: '#60a5fa',
  subtleBg: 'rgba(255, 255, 255, 0.03)',
  subtleBgStrong: 'rgba(255, 255, 255, 0.06)',
  inputBg: 'rgba(0, 0, 0, 0.3)',
  overlayBg: 'rgba(0, 0, 0, 0.25)',
  toastSuccessBg: '#0f291e',
  toastErrorBg: '#2e1214',
  chartGrid: 'rgba(255, 255, 255, 0.06)',
  chartGridStrong: 'rgba(255, 255, 255, 0.07)',
}

export const LIGHT_COLORS = {
  bg: '#f1f5f9',
  bgSecondary: '#ffffff',
  card: '#ffffff',
  cardHover: '#f8fafc',
  cardBorder: '#e2e8f0',
  cardBorderActive: '#cbd5e1',

  // Brand Colors
  primary: '#059669',
  primaryDark: '#047857',
  primaryLight: '#047857',
  primaryGlow: 'rgba(5, 150, 105, 0.14)',

  solar: '#d97706',
  solarGlow: 'rgba(217, 119, 6, 0.16)',

  temp: '#ea580c',
  tempGlow: 'rgba(234, 88, 12, 0.16)',

  humidity: '#0284c7',
  humidityGlow: 'rgba(2, 132, 199, 0.14)',

  moisture: '#059669',
  weight: '#7c3aed',
  weightGlow: 'rgba(124, 58, 237, 0.14)',

  // Status colors
  success: '#059669',
  warning: '#d97706',
  danger: '#dc2626',
  info: '#2563eb',

  // Text
  textPrimary: '#0f172a',
  textSecondary: '#475569',
  textMuted: '#64748b',
  textInverse: '#ffffff',

  // Bottom Nav
  navBg: 'rgba(255, 255, 255, 0.97)',
  navBorder: '#e2e8f0',
  navActive: '#059669',
  navInactive: '#64748b',

  // Semantic extras
  dangerText: '#b91c1c',
  infoText: '#1d4ed8',
  subtleBg: 'rgba(15, 23, 42, 0.04)',
  subtleBgStrong: 'rgba(15, 23, 42, 0.07)',
  inputBg: 'rgba(15, 23, 42, 0.05)',
  overlayBg: 'rgba(15, 23, 42, 0.06)',
  toastSuccessBg: '#ecfdf5',
  toastErrorBg: '#fef2f2',
  chartGrid: 'rgba(15, 23, 42, 0.08)',
  chartGridStrong: 'rgba(15, 23, 42, 0.1)',
}

const PALETTES = { dark: DARK_COLORS, light: LIGHT_COLORS }

let activeMode = 'dark'
let activeColors = DARK_COLORS

export function getActiveTheme() {
  return activeMode
}

export function setActiveTheme(mode) {
  const next = mode === 'light' ? 'light' : 'dark'
  activeMode = next
  activeColors = PALETTES[next]
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    document.documentElement.style.colorScheme = next
    if (document.body) document.body.style.backgroundColor = activeColors.bg
  }
  return next
}

// THEME.colors is a live view of the active palette, so inline usages like
// `color={THEME.colors.primary}` update automatically when the theme changes.
export const THEME = {
  colors: new Proxy({}, {
    get: (_, key) => activeColors[key],
  }),
  radii: {
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
    full: 9999,
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
    xxl: 32,
  },
  typography: {
    fontFamily: 'System',
  },
}

// Theme-aware StyleSheet factory. Usage:
//   const styles = createThemedStyles(() => ({ card: { backgroundColor: THEME.colors.card } }))
// The sheet is built lazily for the active palette and rebuilt after a theme switch.
const sheetCache = new WeakMap()

export function createThemedStyles(factory) {
  let byPalette = sheetCache.get(factory)
  if (!byPalette) {
    byPalette = new Map()
    sheetCache.set(factory, byPalette)
  }
  const sheet = () => {
    let s = byPalette.get(activeColors)
    if (!s) {
      s = StyleSheet.create(factory(activeColors))
      byPalette.set(activeColors, s)
    }
    return s
  }
  return new Proxy({}, {
    get: (_, prop) => sheet()[prop],
    ownKeys: () => Reflect.ownKeys(sheet()),
    getOwnPropertyDescriptor: (_, prop) => {
      const s = sheet()
      if (prop in s) {
        return { configurable: true, enumerable: true, writable: false, value: s[prop] }
      }
      return undefined
    },
  })
}
