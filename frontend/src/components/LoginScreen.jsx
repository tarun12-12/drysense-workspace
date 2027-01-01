import React, { useState, useEffect } from "react"
import {
  View, Text, TextInput, TouchableOpacity, ActivityIndicator, ScrollView, KeyboardAvoidingView, Platform,
} from "react-native"
import { Ionicons } from "@expo/vector-icons"
import { THEME, createThemedStyles } from "../theme"
import { loginUser, loginWithGoogle, forgotPassword, resetPassword } from "../api"
import { getGoogleAccessToken, preloadGoogleScript } from "../googleAuth"
import { ThemeToggle } from "./ThemeToggle"
import { GoogleAuthButton } from "./GoogleAuthButton"

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function LoginScreen({ onLoginSuccess, onGoToSignup, themeMode = "dark", onThemeChange }) {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState("")
  const [successMessage, setSuccessMessage] = useState("")
  const [emailFocused, setEmailFocused] = useState(false)
  const [passwordFocused, setPasswordFocused] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)

  // Forgot-password flow
  const [view, setView] = useState("login") // 'login' | 'forgot'
  const [resetStage, setResetStage] = useState("request") // 'request' | 'verify'
  const [resetEmail, setResetEmail] = useState("")
  const [resetCode, setResetCode] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmNewPassword, setConfirmNewPassword] = useState("")
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [resetLoading, setResetLoading] = useState(false)
  const [resetError, setResetError] = useState("")
  const [resetInfo, setResetInfo] = useState("")
  const [resetDevCode, setResetDevCode] = useState("")
  const [resetFocused, setResetFocused] = useState(null)

  useEffect(() => {
    preloadGoogleScript()
  }, [])

  const handleLogin = async () => {
    setError("")
    setSuccessMessage("")
    if (!email.trim()) { setError("Please enter your email address."); return }
    if (!password) { setError("Please enter your password."); return }
    setIsLoading(true)
    try {
      const res = await loginUser(email.trim().toLowerCase(), password)
      if (res.success) {
        onLoginSuccess(res.user)
      } else {
        setError(res.error || "Invalid email or password.")
      }
    } catch (err) {
      setError("Connection failed. Please check your network.")
    } finally {
      setIsLoading(false)
    }
  }

  const handleGoogle = async () => {
    setError("")
    setSuccessMessage("")
    setGoogleLoading(true)
    try {
      const accessToken = await getGoogleAccessToken()
      const res = await loginWithGoogle(accessToken)
      if (res.success) {
        onLoginSuccess(res.user)
      } else {
        setError(res.error || "Google sign-in failed. Please try again.")
      }
    } catch (e) {
      setError(e?.message || "Google sign-in failed. Please try again.")
    } finally {
      setGoogleLoading(false)
    }
  }

  const openForgot = () => {
    setError("")
    setSuccessMessage("")
    setResetEmail(email.trim())
    setResetStage("request")
    setResetCode("")
    setNewPassword("")
    setConfirmNewPassword("")
    setShowNewPassword(false)
    setResetError("")
    setResetInfo("")
    setResetDevCode("")
    setResetFocused(null)
    setView("forgot")
  }

  const closeForgot = () => {
    setView("login")
    setResetError("")
    setResetInfo("")
  }

  const handleSendResetCode = async () => {
    setResetError("")
    setResetInfo("")
    const target = resetEmail.trim().toLowerCase()
    if (!EMAIL_RE.test(target)) { setResetError("Please enter a valid email address."); return }
    setResetLoading(true)
    try {
      const res = await forgotPassword(target)
      if (!res.success) {
        setResetError(res.error || "Could not send the reset code.")
        return
      }
      setResetEmail(target)
      setResetInfo(res.message || "If an account exists for that email, a 6-digit reset code has been sent.")
      if (res.devCode) {
        setResetDevCode(res.devCode)
        setResetCode(res.devCode)
      }
      setResetStage("verify")
    } finally {
      setResetLoading(false)
    }
  }

  const handleResetPassword = async () => {
    setResetError("")
    const target = resetEmail.trim().toLowerCase()
    if (!/^\d{6}$/.test(resetCode.trim())) { setResetError("Enter the 6-digit code from your email."); return }
    if (newPassword.length < 6) { setResetError("New password must be at least 6 characters."); return }
    if (newPassword !== confirmNewPassword) { setResetError("Passwords do not match."); return }
    setResetLoading(true)
    try {
      const res = await resetPassword(target, resetCode.trim(), newPassword)
      if (!res.success) {
        setResetError(res.error || "Could not reset the password.")
        return
      }
      setEmail(target)
      setPassword("")
      setView("login")
      setSuccessMessage("Password updated. Sign in with your new password.")
      setResetCode("")
      setNewPassword("")
      setConfirmNewPassword("")
      setResetDevCode("")
      setResetInfo("")
    } finally {
      setResetLoading(false)
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.keyboardView}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      {/* Theme selector — top right corner */}
      <View style={styles.themeCorner}>
        <ThemeToggle themeMode={themeMode} onThemeChange={onThemeChange} />
      </View>

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.brandSection}>
          <View style={styles.logoBadge}>
            <Ionicons name="sunny" size={36} color={THEME.colors.solar} />
          </View>
          <Text style={styles.brandName}>DrySense</Text>
          <Text style={styles.brandTagline}>Solar Dehydrator Telemetry</Text>
          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>
              {view === "forgot" ? "Account recovery" : "Sign in to continue"}
            </Text>
            <View style={styles.dividerLine} />
          </View>
        </View>

        {view === "forgot" ? (
          <View style={styles.card}>
            <TouchableOpacity
              style={styles.backLink}
              onPress={closeForgot}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Back to sign in"
            >
              <Ionicons name="arrow-back" size={14} color={THEME.colors.textSecondary} />
              <Text style={styles.backLinkText}>Back to sign in</Text>
            </TouchableOpacity>

            <Text style={styles.cardTitle}>
              {resetStage === "request" ? "Forgot password?" : "Enter reset code"}
            </Text>
            <Text style={styles.cardSubtitle}>
              {resetStage === "request"
                ? "Enter your account email and we'll send you a 6-digit code to reset your password."
                : `We sent a 6-digit reset code to ${resetEmail}. Enter it below and choose a new password.`}
            </Text>

            {!!resetError && (
              <View style={styles.errorBanner}>
                <Ionicons name="alert-circle" size={15} color={THEME.colors.danger} />
                <Text style={styles.errorText}>{resetError}</Text>
              </View>
            )}
            {!!resetInfo && (
              <View style={styles.infoBanner}>
                <Ionicons name="mail-outline" size={15} color={THEME.colors.primary} />
                <Text style={styles.infoText}>{resetInfo}</Text>
              </View>
            )}

            {resetStage === "request" ? (
              <>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>EMAIL ADDRESS</Text>
                  <View style={[styles.inputWrap, resetFocused === "email" && styles.inputWrapFocused]}>
                    <Ionicons
                      name="mail-outline" size={16}
                      color={resetFocused === "email" ? THEME.colors.primary : THEME.colors.textMuted}
                      style={styles.inputIcon}
                    />
                    <TextInput
                      style={styles.input}
                      value={resetEmail}
                      onChangeText={setResetEmail}
                      onFocus={() => setResetFocused("email")}
                      onBlur={() => setResetFocused(null)}
                      placeholder="you@example.com"
                      placeholderTextColor={THEME.colors.textMuted}
                      autoCapitalize="none"
                      keyboardType="email-address"
                      returnKeyType="send"
                      onSubmitEditing={handleSendResetCode}
                    />
                  </View>
                </View>

                <TouchableOpacity
                  style={[styles.btnPrimary, resetLoading && styles.btnDisabled]}
                  onPress={handleSendResetCode}
                  disabled={resetLoading}
                  activeOpacity={0.85}
                >
                  {resetLoading ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <>
                      <Ionicons name="mail-outline" size={17} color="#fff" />
                      <Text style={styles.btnPrimaryText}>Send reset code</Text>
                    </>
                  )}
                </TouchableOpacity>
              </>
            ) : (
              <>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>6-DIGIT CODE</Text>
                  <View style={[styles.inputWrap, resetFocused === "code" && styles.inputWrapFocused]}>
                    <Ionicons
                      name="keypad-outline" size={16}
                      color={resetFocused === "code" ? THEME.colors.primary : THEME.colors.textMuted}
                      style={styles.inputIcon}
                    />
                    <TextInput
                      style={[styles.input, styles.codeInput]}
                      value={resetCode}
                      onChangeText={(v) => setResetCode(v.replace(/[^0-9]/g, "").slice(0, 6))}
                      onFocus={() => setResetFocused("code")}
                      onBlur={() => setResetFocused(null)}
                      placeholder="123456"
                      placeholderTextColor={THEME.colors.textMuted}
                      keyboardType="number-pad"
                      maxLength={6}
                    />
                  </View>
                  {!!resetDevCode && (
                    <Text style={styles.devHint}>
                      Dev mode: your reset code is {resetDevCode} (email delivery is not configured).
                    </Text>
                  )}
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>NEW PASSWORD</Text>
                  <View style={[styles.inputWrap, resetFocused === "new" && styles.inputWrapFocused]}>
                    <Ionicons
                      name="lock-closed-outline" size={16}
                      color={resetFocused === "new" ? THEME.colors.primary : THEME.colors.textMuted}
                      style={styles.inputIcon}
                    />
                    <TextInput
                      style={[styles.input, { flex: 1 }]}
                      value={newPassword}
                      onChangeText={setNewPassword}
                      onFocus={() => setResetFocused("new")}
                      onBlur={() => setResetFocused(null)}
                      placeholder="At least 6 characters"
                      placeholderTextColor={THEME.colors.textMuted}
                      secureTextEntry={!showNewPassword}
                    />
                    <TouchableOpacity
                      onPress={() => setShowNewPassword((v) => !v)}
                      style={styles.eyeBtn}
                      activeOpacity={0.7}
                    >
                      <Ionicons
                        name={showNewPassword ? "eye-off-outline" : "eye-outline"}
                        size={16}
                        color={THEME.colors.textMuted}
                      />
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>CONFIRM NEW PASSWORD</Text>
                  <View style={[styles.inputWrap, resetFocused === "confirm" && styles.inputWrapFocused]}>
                    <Ionicons
                      name="lock-closed-outline" size={16}
                      color={resetFocused === "confirm" ? THEME.colors.primary : THEME.colors.textMuted}
                      style={styles.inputIcon}
                    />
                    <TextInput
                      style={styles.input}
                      value={confirmNewPassword}
                      onChangeText={setConfirmNewPassword}
                      onFocus={() => setResetFocused("confirm")}
                      onBlur={() => setResetFocused(null)}
                      placeholder="Re-enter new password"
                      placeholderTextColor={THEME.colors.textMuted}
                      secureTextEntry={!showNewPassword}
                      returnKeyType="done"
                      onSubmitEditing={handleResetPassword}
                    />
                  </View>
                </View>

                <TouchableOpacity
                  style={[styles.btnPrimary, resetLoading && styles.btnDisabled]}
                  onPress={handleResetPassword}
                  disabled={resetLoading}
                  activeOpacity={0.85}
                >
                  {resetLoading ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <>
                      <Ionicons name="checkmark-circle-outline" size={17} color="#fff" />
                      <Text style={styles.btnPrimaryText}>Reset password</Text>
                    </>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.resendLink}
                  onPress={handleSendResetCode}
                  disabled={resetLoading}
                  activeOpacity={0.7}
                >
                  <Text style={styles.resendText}>{"Didn't get the code? Send it again"}</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Welcome back</Text>
            <Text style={styles.cardSubtitle}>Sign in to monitor your solar drying cycles.</Text>

            {!!successMessage && (
              <View style={styles.successBanner}>
                <Ionicons name="checkmark-circle" size={15} color={THEME.colors.primary} />
                <Text style={styles.successText}>{successMessage}</Text>
              </View>
            )}

            {!!error && (
              <View style={styles.errorBanner}>
                <Ionicons name="alert-circle" size={15} color={THEME.colors.danger} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>EMAIL ADDRESS</Text>
              <View style={[styles.inputWrap, emailFocused && styles.inputWrapFocused]}>
                <Ionicons
                  name="mail-outline" size={16}
                  color={emailFocused ? THEME.colors.primary : THEME.colors.textMuted}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={styles.input}
                  value={email}
                  onChangeText={setEmail}
                  onFocus={() => setEmailFocused(true)}
                  onBlur={() => setEmailFocused(false)}
                  placeholder="you@example.com"
                  placeholderTextColor={THEME.colors.textMuted}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  returnKeyType="next"
                />
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Text style={[styles.fieldLabel, styles.fieldLabelInline]}>PASSWORD</Text>
                <TouchableOpacity
                  onPress={openForgot}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="Forgot password"
                >
                  <Text style={styles.forgotLink}>Forgot password?</Text>
                </TouchableOpacity>
              </View>
              <View style={[styles.inputWrap, passwordFocused && styles.inputWrapFocused]}>
                <Ionicons
                  name="lock-closed-outline" size={16}
                  color={passwordFocused ? THEME.colors.primary : THEME.colors.textMuted}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={password}
                  onChangeText={setPassword}
                  onFocus={() => setPasswordFocused(true)}
                  onBlur={() => setPasswordFocused(false)}
                  placeholder="Your password"
                  placeholderTextColor={THEME.colors.textMuted}
                  secureTextEntry={!showPassword}
                  returnKeyType="done"
                  onSubmitEditing={handleLogin}
                />
                <TouchableOpacity onPress={() => setShowPassword((v) => !v)} style={styles.eyeBtn} activeOpacity={0.7}>
                  <Ionicons name={showPassword ? "eye-off-outline" : "eye-outline"} size={16} color={THEME.colors.textMuted} />
                </TouchableOpacity>
              </View>
            </View>

            <TouchableOpacity
              style={[styles.btnPrimary, isLoading && styles.btnDisabled]}
              onPress={handleLogin}
              disabled={isLoading}
              activeOpacity={0.85}
            >
              {isLoading ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <>
                  <Ionicons name="log-in-outline" size={17} color="#fff" />
                  <Text style={styles.btnPrimaryText}>Sign In</Text>
                </>
              )}
            </TouchableOpacity>

            <View style={styles.orRow}>
              <View style={styles.orLine} />
              <Text style={styles.orText}>or</Text>
              <View style={styles.orLine} />
            </View>

            <GoogleAuthButton
              label="Continue with Google"
              onPress={handleGoogle}
              loading={googleLoading}
              disabled={isLoading}
            />
            <Text style={styles.googleHelper}>
              Sign in or create an account using your Google email
            </Text>
          </View>
        )}

        <View style={styles.footer}>
          <Text style={styles.footerText}>{"Don't have an account? "}</Text>
          <TouchableOpacity onPress={onGoToSignup} activeOpacity={0.7}>
            <Text style={styles.footerLink}>Create one</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.versionBadge}>
          <View style={styles.statusDot} />
          <Text style={styles.versionText}>DrySense v1.0 - Secure Auth</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = createThemedStyles(() => ({
  keyboardView: { flex: 1, backgroundColor: THEME.colors.bg },
  container: { flex: 1, backgroundColor: THEME.colors.bg },
  content: {
    flexGrow: 1, alignItems: "center", justifyContent: "center",
    paddingHorizontal: 20, paddingVertical: 48,
  },
  themeCorner: {
    position: "absolute", top: 16, right: 20, zIndex: 10,
    alignItems: "flex-end",
  },
  brandSection: { alignItems: "center", marginBottom: 28, width: "100%", maxWidth: 420 },
  logoBadge: {
    width: 72, height: 72, borderRadius: 20,
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    borderWidth: 1.5, borderColor: "rgba(245, 158, 11, 0.35)",
    alignItems: "center", justifyContent: "center", marginBottom: 14,
  },
  brandName: { fontSize: 30, fontWeight: "900", color: THEME.colors.textPrimary, letterSpacing: 0.5 },
  brandTagline: { fontSize: 12, color: THEME.colors.textMuted, marginTop: 4, letterSpacing: 0.5 },
  dividerRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 24, width: "100%" },
  dividerLine: { flex: 1, height: 1, backgroundColor: THEME.colors.cardBorder },
  dividerText: { fontSize: 11, color: THEME.colors.textMuted, fontWeight: "500" },
  card: {
    width: "100%", maxWidth: 420, backgroundColor: THEME.colors.card,
    borderRadius: THEME.radii.xl, borderWidth: 1, borderColor: THEME.colors.cardBorder,
    padding: 24, marginBottom: 20,
  },
  cardTitle: { fontSize: 20, fontWeight: "800", color: THEME.colors.textPrimary, marginBottom: 4 },
  cardSubtitle: { fontSize: 12, color: THEME.colors.textMuted, marginBottom: 20 },
  successBanner: {
    flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: "rgba(16, 185, 129, 0.1)", borderWidth: 1,
    borderColor: "rgba(16, 185, 129, 0.3)", borderRadius: THEME.radii.md,
    padding: 10, marginBottom: 16,
  },
  successText: { flex: 1, fontSize: 12, color: THEME.colors.primary, fontWeight: "600" },
  infoBanner: {
    flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: "rgba(16, 185, 129, 0.08)", borderWidth: 1,
    borderColor: "rgba(16, 185, 129, 0.25)", borderRadius: THEME.radii.md,
    padding: 10, marginBottom: 16,
  },
  infoText: { flex: 1, fontSize: 12, color: THEME.colors.textSecondary, fontWeight: "500" },
  errorBanner: {
    flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: "rgba(239, 68, 68, 0.12)", borderWidth: 1,
    borderColor: "rgba(239, 68, 68, 0.3)", borderRadius: THEME.radii.md,
    padding: 10, marginBottom: 16,
  },
  errorText: { flex: 1, fontSize: 12, color: THEME.colors.dangerText, fontWeight: "500" },
  fieldGroup: { marginBottom: 14 },
  labelRow: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    marginBottom: 6,
  },
  fieldLabel: {
    fontSize: 10, fontWeight: "700", color: THEME.colors.textSecondary,
    marginBottom: 6, letterSpacing: 0.8,
  },
  fieldLabelInline: { marginBottom: 0 },
  forgotLink: { fontSize: 11, fontWeight: "700", color: THEME.colors.primary },
  inputWrap: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: THEME.colors.inputBg, borderWidth: 1.5,
    borderColor: THEME.colors.cardBorder, borderRadius: THEME.radii.md,
    paddingHorizontal: 12, minHeight: 46,
  },
  inputWrapFocused: { borderColor: THEME.colors.primary, backgroundColor: "rgba(16, 185, 129, 0.04)" },
  inputIcon: { marginRight: 8 },
  input: { flex: 1, color: THEME.colors.textPrimary, fontSize: 14, paddingVertical: 10 },
  codeInput: { letterSpacing: 4, fontWeight: "700", fontSize: 16 },
  eyeBtn: { padding: 4, marginLeft: 4 },
  btnPrimary: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
    backgroundColor: THEME.colors.primary, borderRadius: THEME.radii.md,
    paddingVertical: 14, marginTop: 6,
  },
  btnDisabled: { opacity: 0.65 },
  btnPrimaryText: { color: "#ffffff", fontSize: 15, fontWeight: "800", letterSpacing: 0.3 },
  orRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 18, marginBottom: 12 },
  orLine: { flex: 1, height: 1, backgroundColor: THEME.colors.cardBorder },
  orText: { fontSize: 11, color: THEME.colors.textMuted, fontWeight: "600" },
  googleHelper: { fontSize: 11, color: THEME.colors.textMuted, textAlign: "center", marginTop: 10 },
  backLink: {
    flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 6,
    marginBottom: 14, paddingVertical: 4, paddingRight: 8,
  },
  backLinkText: { fontSize: 12, fontWeight: "600", color: THEME.colors.textSecondary },
  devHint: { fontSize: 11, color: THEME.colors.solar, marginTop: 6, lineHeight: 15 },
  resendLink: { alignItems: "center", marginTop: 14, paddingVertical: 4 },
  resendText: { fontSize: 12, fontWeight: "600", color: THEME.colors.primary },
  footer: { flexDirection: "row", alignItems: "center", marginBottom: 24 },
  footerText: { fontSize: 13, color: THEME.colors.textMuted },
  footerLink: { fontSize: 13, fontWeight: "700", color: THEME.colors.primary },
  versionBadge: { flexDirection: "row", alignItems: "center", gap: 6, opacity: 0.5 },
  statusDot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: THEME.colors.primary },
  versionText: { fontSize: 10, color: THEME.colors.textMuted },
}))
