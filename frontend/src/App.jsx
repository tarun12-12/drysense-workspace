import React, { useState, useEffect } from 'react'
import {
  View, StatusBar, SafeAreaView, Platform,
} from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { initApiBase, getCurrentUser, logoutUser } from './api'
import { THEME, createThemedStyles, setActiveTheme } from './theme'
import { Header } from './components/Header'
import { BottomNavBar } from './components/BottomNavBar'
import { DashboardTab } from './components/DashboardTab'
import { SensorsTab } from './components/SensorsTab'
import { AnalyticsTab } from './components/AnalyticsTab'
import { HistoryTab } from './components/HistoryTab'
import { SettingsTab } from './components/SettingsTab'
import { ProfileTab } from './components/ProfileTab'
import { Toast } from './components/Toast'
import { LoginScreen } from './components/LoginScreen'
import { SignupScreen } from './components/SignupScreen'

const THEME_STORAGE_KEY = 'drysense_theme_mode'

export default function App() {
  // Auth
  const [authUser, setAuthUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [authScreen, setAuthScreen] = useState('login')

  // Theme ('dark' | 'light')
  const [themeMode, setThemeMode] = useState('dark')

  // App state
  const [activePage, setActivePage] = useState('Dashboard')
  const [toast, setToast] = useState(null)
  const [hasActiveSession, setHasActiveSession] = useState(false)
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0)

  const showToast = (message, type = 'success') => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 3800)
  }

  // Check persisted session + theme on startup
  useEffect(() => {
    async function checkAuth() {
      try {
        const savedTheme = await AsyncStorage.getItem(THEME_STORAGE_KEY)
        if (savedTheme === 'light' || savedTheme === 'dark') {
          setActiveTheme(savedTheme)
          setThemeMode(savedTheme)
        }
      } catch (_) {
        // Keep the default dark theme if storage is unavailable
      }
      await initApiBase()
      const saved = await getCurrentUser()
      setAuthUser(saved || false)
      setAuthLoading(false)
    }
    checkAuth()
  }, [])

  const handleThemeChange = (mode) => {
    const next = setActiveTheme(mode)
    setThemeMode(next)
    AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch(() => {})
  }

  const handleLogout = async () => {
    await logoutUser()
    setAuthUser(false)
    setActivePage('Dashboard')
    setAuthScreen('login')
    setHasActiveSession(false)
  }

  const handleSessionChange = () => {
    setHistoryRefreshKey((k) => k + 1)
  }

  const statusBarStyle = themeMode === 'light' ? 'dark-content' : 'light-content'

  // Auth loading — blank splash
  if (authLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar barStyle={statusBarStyle} backgroundColor={THEME.colors.bg} />
      </SafeAreaView>
    )
  }

  // Not authenticated — show login/signup
  if (!authUser) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar barStyle={statusBarStyle} backgroundColor={THEME.colors.bg} />
        {authScreen === 'login' ? (
          <LoginScreen
            onLoginSuccess={(user) => setAuthUser(user)}
            onGoToSignup={() => setAuthScreen('signup')}
            themeMode={themeMode}
            onThemeChange={handleThemeChange}
          />
        ) : (
          <SignupScreen
            onSignupSuccess={(user) => setAuthUser(user)}
            onGoToLogin={() => setAuthScreen('login')}
            themeMode={themeMode}
            onThemeChange={handleThemeChange}
          />
        )}
      </SafeAreaView>
    )
  }

  // Main app
  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle={statusBarStyle} backgroundColor={THEME.colors.bgSecondary} />
      <Toast toast={toast} />

      <Header
        activePage={activePage}
        isOnline={true}
        onRefresh={() => setHistoryRefreshKey((k) => k + 1)}
        isRefreshing={false}
        activeCycle={hasActiveSession ? { status: 'running' } : null}
        user={authUser}
        onLogout={handleLogout}
        onOpenProfile={() => setActivePage('Profile')}
        themeMode={themeMode}
        onThemeChange={handleThemeChange}
      />

      <View style={styles.content}>
        {activePage === 'Dashboard' && (
          <DashboardTab
            onSessionChange={handleSessionChange}
          />
        )}
        {activePage === 'Sensors' && (
          <SensorsTab refreshKey={historyRefreshKey} />
        )}
        {activePage === 'Analytics' && (
          <AnalyticsTab />
        )}
        {activePage === 'History' && (
          <HistoryTab refreshKey={historyRefreshKey} />
        )}
        {activePage === 'Profile' && (
          <ProfileTab
            user={authUser}
            onLogout={handleLogout}
            onOpenSettings={() => setActivePage('Settings')}
          />
        )}
        {activePage === 'Settings' && (
          <SettingsTab
            systemInfo={{ id: 'dryer-unit-01', name: 'Dryer unit 01' }}
            isOnline={true}
            onBack={() => setActivePage('Profile')}
          />
        )}
      </View>

      <BottomNavBar
        activePage={activePage}
        setActivePage={setActivePage}
        hasActiveSession={hasActiveSession}
      />
    </SafeAreaView>
  )
}

const styles = createThemedStyles(() => ({
  safeArea: {
    flex: 1,
    backgroundColor: THEME.colors.bg,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
  },
  content: {
    flex: 1,
    backgroundColor: THEME.colors.bg,
  },
}))
