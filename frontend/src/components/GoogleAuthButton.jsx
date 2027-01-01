import React from 'react'
import { Text, TouchableOpacity, ActivityIndicator, Platform } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { THEME, createThemedStyles } from '../theme'

export function GoogleAuthButton({ label = 'Continue with Google', onPress, loading = false, disabled = false }) {
  return (
    <TouchableOpacity
      style={[styles.googleBtn, (loading || disabled) && styles.googleBtnDisabled]}
      onPress={onPress}
      disabled={loading || disabled}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {loading ? (
        <ActivityIndicator size="small" color="#4285F4" />
      ) : (
        <Ionicons name="logo-google" size={17} color="#4285F4" />
      )}
      <Text style={styles.googleBtnText}>
        {loading ? 'Connecting to Google…' : label}
      </Text>
    </TouchableOpacity>
  )
}

const styles = createThemedStyles(() => ({
  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#dadce0',
    borderRadius: THEME.radii.md,
    paddingVertical: 12,
    paddingHorizontal: 14,
    cursor: Platform.OS === 'web' ? 'pointer' : undefined,
  },
  googleBtnDisabled: { opacity: 0.65 },
  googleBtnText: {
    color: '#1f1f1f',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
}))
