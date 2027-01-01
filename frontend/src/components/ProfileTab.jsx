import React from 'react'
import { View, Text, TouchableOpacity, ScrollView } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { THEME, createThemedStyles } from '../theme'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function getInitials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return 'U'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function formatDate(value) {
  if (!value) return null
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return null
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

function roleLabel(role) {
  const r = String(role || 'operator').toLowerCase()
  if (r === 'admin' || r === 'administrator') return 'Administrator'
  return r.charAt(0).toUpperCase() + r.slice(1)
}

function DetailRow({ icon, label, value, last }) {
  return (
    <View style={[styles.detailRow, !last && styles.detailRowBorder]}>
      <Ionicons name={icon} size={16} color={THEME.colors.textMuted} style={styles.detailIcon} />
      <View style={styles.detailTextWrap}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={styles.detailValue} numberOfLines={1} ellipsizeMode="middle" selectable>
          {value}
        </Text>
      </View>
    </View>
  )
}

export function ProfileTab({ user, onLogout, onOpenSettings }) {
  const name = user?.name || 'DrySense User'
  const email = user?.email || 'Not available'
  const role = roleLabel(user?.role)
  const joined = formatDate(user?.createdAt)
  const accountId = user?.id || '—'
  const isAdmin = String(user?.role || '').toLowerCase().startsWith('admin')

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.eyebrow}>ACCOUNT</Text>
        <Text style={styles.title}>My Profile</Text>
        <Text style={styles.subtitle}>View your DrySense account details and manage app preferences.</Text>
      </View>

      {/* Identity card */}
      <View style={styles.heroCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{getInitials(name)}</Text>
        </View>
        <View style={styles.heroMeta}>
          <Text style={styles.name}>{name}</Text>
          <Text style={styles.email}>{email}</Text>
          <View style={styles.rolePill}>
            <Ionicons
              name={isAdmin ? 'shield-checkmark' : 'person'}
              size={11}
              color={THEME.colors.primaryLight}
            />
            <Text style={styles.rolePillText}>{role}</Text>
          </View>
        </View>
      </View>

      {/* Account details */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Ionicons name="id-card-outline" size={18} color={THEME.colors.primary} />
          <Text style={styles.cardTitle}>Account Details</Text>
        </View>
        <DetailRow icon="mail-outline" label="Email address" value={email} />
        <DetailRow icon="shield-checkmark-outline" label="Role" value={role} />
        {joined ? (
          <DetailRow icon="calendar-outline" label="Member since" value={joined} />
        ) : null}
        <DetailRow icon="finger-print-outline" label="Account ID" value={accountId} last />
      </View>

      {/* App & device */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Ionicons name="options-outline" size={18} color={THEME.colors.solar} />
          <Text style={styles.cardTitle}>App & Device</Text>
        </View>

        <TouchableOpacity
          style={styles.linkRow}
          onPress={onOpenSettings}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Open device and connection settings"
        >
          <View style={styles.linkIcon}>
            <Ionicons name="settings-outline" size={18} color={THEME.colors.primaryLight} />
          </View>
          <View style={styles.linkTextWrap}>
            <Text style={styles.linkTitle}>Device & Connection Settings</Text>
            <Text style={styles.linkSubtitle}>
              Backend URL, hardware info, alarms & sensor calibration
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={THEME.colors.textMuted} />
        </TouchableOpacity>

        <View style={[styles.linkRow, styles.linkRowBorder]}>
          <View style={styles.linkIcon}>
            <Ionicons name="phone-portrait-outline" size={18} color={THEME.colors.humidity} />
          </View>
          <View style={styles.linkTextWrap}>
            <Text style={styles.linkTitle}>DrySense App</Text>
            <Text style={styles.linkSubtitle}>Version 1.0 · Solar Dehydrator Telemetry</Text>
          </View>
        </View>
      </View>

      {/* Sign out */}
      <TouchableOpacity
        style={styles.signOutBtn}
        onPress={onLogout}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel="Sign out of DrySense"
      >
        <Ionicons name="log-out-outline" size={18} color={THEME.colors.dangerText} />
        <Text style={styles.signOutText}>Sign out</Text>
      </TouchableOpacity>

      <Text style={styles.footer}>Signed in as {email}</Text>
    </ScrollView>
  )
}

const styles = createThemedStyles(() => ({
  container: {
    flex: 1,
    backgroundColor: THEME.colors.bg,
  },
  content: {
    padding: 16,
    paddingBottom: 40,
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    marginBottom: 16,
  },
  eyebrow: {
    color: THEME.colors.primary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: THEME.colors.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: THEME.colors.textMuted,
    marginTop: 2,
  },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    backgroundColor: THEME.colors.card,
    borderRadius: THEME.radii.xl,
    padding: 18,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    marginBottom: 16,
  },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: THEME.radii.full,
    backgroundColor: THEME.colors.primaryDark,
    borderWidth: 2,
    borderColor: THEME.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 24,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: 0.5,
  },
  heroMeta: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    fontSize: 19,
    fontWeight: '800',
    color: THEME.colors.textPrimary,
  },
  email: {
    fontSize: 12,
    color: THEME.colors.textSecondary,
    marginTop: 2,
  },
  rolePill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    marginTop: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: THEME.radii.full,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
  },
  rolePillText: {
    fontSize: 10,
    fontWeight: '700',
    color: THEME.colors.primaryLight,
    letterSpacing: 0.3,
  },
  card: {
    backgroundColor: THEME.colors.card,
    borderRadius: THEME.radii.lg,
    padding: 16,
    borderWidth: 1,
    borderColor: THEME.colors.cardBorder,
    marginBottom: 16,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: THEME.colors.textPrimary,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
  },
  detailRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: THEME.colors.cardBorder,
  },
  detailIcon: {
    marginRight: 10,
  },
  detailTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  detailLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: THEME.colors.textMuted,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  detailValue: {
    fontSize: 13,
    color: THEME.colors.textPrimary,
    fontWeight: '500',
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  linkRowBorder: {
    borderTopWidth: 1,
    borderTopColor: THEME.colors.cardBorder,
  },
  linkIcon: {
    width: 36,
    height: 36,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.subtleBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  linkTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.colors.textPrimary,
  },
  linkSubtitle: {
    fontSize: 11,
    color: THEME.colors.textMuted,
    marginTop: 2,
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
    borderRadius: THEME.radii.md,
    paddingVertical: 13,
  },
  signOutText: {
    fontSize: 14,
    fontWeight: '700',
    color: THEME.colors.dangerText,
  },
  footer: {
    textAlign: 'center',
    fontSize: 11,
    color: THEME.colors.textMuted,
    marginTop: 14,
  },
}))
