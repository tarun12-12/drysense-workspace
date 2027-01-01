import React from 'react'
import { View, Text, TouchableOpacity, Platform } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { THEME, createThemedStyles } from '../theme'

const OPTIONS = [
  { mode: 'dark',  label: 'Dark',  icon: 'moon-outline', a11y: 'Use dark theme'  },
  { mode: 'light', label: 'Light', icon: 'sunny-outline', a11y: 'Use light theme' },
]

export function ThemeToggle({ themeMode = 'dark', onThemeChange, compact = false }) {
  return (
    <View
      style={[styles.toggle, compact && styles.toggleCompact]}
      accessibilityRole="radiogroup"
      accessibilityLabel="Color theme"
    >
      {OPTIONS.map((opt) => {
        const active = themeMode === opt.mode
        return (
          <TouchableOpacity
            key={opt.mode}
            style={[styles.option, compact && styles.optionCompact, active && styles.optionActive]}
            onPress={() => onThemeChange && onThemeChange(opt.mode)}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={opt.a11y}
            accessibilityState={{ selected: active }}
          >
            <Ionicons
              name={opt.icon}
              size={compact ? 14 : 13}
              color={active ? THEME.colors.primary : THEME.colors.textMuted}
            />
            {!compact && (
              <Text style={[styles.optionText, active && styles.optionTextActive]}>
                {opt.label}
              </Text>
            )}
          </TouchableOpacity>
        )
      })}
    </View>
  )
}

const styles = createThemedStyles(() => ({
  toggle: {
    flexDirection: 'row', alignItems: 'center', gap: 2,
    backgroundColor: THEME.colors.subtleBg,
    borderWidth: 1, borderColor: THEME.colors.cardBorder,
    borderRadius: THEME.radii.full, padding: 3,
  },
  toggleCompact: {
    padding: 2, gap: 1,
  },
  option: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 9, paddingVertical: 5,
    borderRadius: THEME.radii.full,
    borderWidth: 1, borderColor: 'transparent',
    cursor: Platform.OS === 'web' ? 'pointer' : undefined,
  },
  optionCompact: {
    paddingHorizontal: 0, paddingVertical: 0,
    width: 26, height: 26, justifyContent: 'center',
  },
  optionActive: {
    backgroundColor: THEME.colors.card,
    borderColor: THEME.colors.primary,
  },
  optionText: { fontSize: 11, fontWeight: '600', color: THEME.colors.textMuted },
  optionTextActive: { color: THEME.colors.primary, fontWeight: '700' },
}))
