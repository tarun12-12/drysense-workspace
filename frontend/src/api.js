import { Platform } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'

// ── How the app finds the backend ────────────────────────────────────────────
// Production backend (Render): https://drysense-backend-tarun.onrender.com
// • Override anywhere with EXPO_PUBLIC_API_BASE (see README) or in Settings.
// • Deployed web build -> Render cloud backend first, localhost as fallback.
// • Local web dev -> localhost:4000 first, Render backend as fallback.
// • Phone (Expo Go) -> PC on the same WiFi first (update LAN_IP if it
//   changes), Android emulator, then the Render cloud backend.
// Note: Render free instances sleep when idle (~30-60 s cold start).
const LAN_IP = '172.20.52.220'
const CLOUD_ORIGIN = 'https://drysense-backend-tarun.onrender.com'
const ENV_API_BASE = (process.env.EXPO_PUBLIC_API_BASE || '').trim().replace(/\/+$/, '')

function normalizeOrigin(url) {
  return (url || '').trim().replace(/\/+$/, '').replace(/\/api$/, '')
}

function isLocalWebPage() {
  if (typeof window === 'undefined' || !window.location) return true
  const h = window.location.hostname
  return h === 'localhost' || h === '127.0.0.1' || h === '::1'
}

function resolveHosts() {
  if (ENV_API_BASE) return [normalizeOrigin(ENV_API_BASE)]
  if (Platform.OS === 'web') {
    return isLocalWebPage()
      ? ['http://localhost:4000', CLOUD_ORIGIN]
      : [CLOUD_ORIGIN, 'http://localhost:4000']
  }
  return [`http://${LAN_IP}:4000`, 'http://10.0.2.2:4000', CLOUD_ORIGIN]
}

const API_HOSTS = resolveHosts()

let currentApiBase = API_HOSTS[0] + '/api'

// Quick health probe used to auto-pick a working backend URL.
// Cloud (HTTPS) hosts get a longer window because Render free can cold-start.
async function probeApiUrl(host, timeoutMs = 1500) {
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), timeoutMs)
    const res = await fetch(`${host}/api/health`, { signal: ctrl.signal })
    clearTimeout(t)
    const data = await res.json().catch(() => ({ ok: false }))
    return !!data.ok
  } catch (_) {
    return false
  }
}

export async function initApiBase() {
  try {
    const saved = await AsyncStorage.getItem('drysense_api_base')
    if (saved) {
      currentApiBase = saved
      return currentApiBase
    }
  } catch (_) {}
  // No saved setting — try each host and keep the first that answers
  for (const host of API_HOSTS) {
    const timeout = host.startsWith('https://') ? 8000 : 1500
    if (await probeApiUrl(host, timeout)) {
      currentApiBase = `${host}/api`
      return currentApiBase
    }
  }
  currentApiBase = `${API_HOSTS[0]}/api`
  return currentApiBase
}

export function getApiBase() { return currentApiBase }

export async function setApiBase(url) {
  const trimmed = (url || '').trim().replace(/\/+$/, '')
  try {
    if (trimmed) {
      await AsyncStorage.setItem('drysense_api_base', trimmed)
    } else {
      await AsyncStorage.removeItem('drysense_api_base')
    }
  } catch (_) {}
  currentApiBase = trimmed || `${API_HOSTS[0]}/api`
  return currentApiBase
}

// ── Auth ─────────────────────────────────────────────────────────────────────
const AUTH_KEY = 'drysense_auth_user'
const DEMO_USERS = [
  { id: 'user-demo-001', name: 'Admin', email: 'admin@drysense.io', password: 'drysense123', role: 'admin' },
]

export async function loginUser(email, password) {
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 4000)
    const res = await fetch(`${currentApiBase}/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }), signal: ctrl.signal,
    })
    clearTimeout(t)
    const data = await res.json()
    if (!res.ok) return { success: false, error: data.error || 'Invalid credentials.' }
    await AsyncStorage.setItem(AUTH_KEY, JSON.stringify(data.user))
    return { success: true, user: data.user }
  } catch (_) {
    const demo = DEMO_USERS.find((u) => u.email === email && u.password === password)
    if (demo) {
      const user = { id: demo.id, name: demo.name, email: demo.email, role: demo.role }
      await AsyncStorage.setItem(AUTH_KEY, JSON.stringify(user))
      return { success: true, user }
    }
    return { success: false, error: 'Invalid email or password.' }
  }
}

export async function signupUser(name, email, password) {
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 4000)
    const res = await fetch(`${currentApiBase}/auth/signup`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password }), signal: ctrl.signal,
    })
    clearTimeout(t)
    const data = await res.json()
    if (!res.ok) return { success: false, error: data.error || 'Sign-up failed.' }
    await AsyncStorage.setItem(AUTH_KEY, JSON.stringify(data.user))
    return { success: true, user: data.user }
  } catch (_) {
    if (DEMO_USERS.find((u) => u.email === email)) return { success: false, error: 'Email already in use.' }
    const user = { id: `local-${Date.now().toString(36)}`, name, email, role: 'operator' }
    await AsyncStorage.setItem(AUTH_KEY, JSON.stringify(user))
    return { success: true, user }
  }
}

// Sign in OR sign up with Google. `accessToken` comes from Google Identity
// Services in the browser; the backend verifies it with Google before issuing
// a DrySense account/user for that verified email.
export async function loginWithGoogle(accessToken) {
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 25000)
    const res = await fetch(`${currentApiBase}/auth/google`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken }), signal: ctrl.signal,
    })
    clearTimeout(t)
    const data = await res.json().catch(() => ({}))
    if (!res.ok) return { success: false, error: data.error || 'Google sign-in failed.' }
    await AsyncStorage.setItem(AUTH_KEY, JSON.stringify(data.user))
    return { success: true, user: data.user }
  } catch (_) {
    return { success: false, error: 'Could not reach the server. Please try again.' }
  }
}

export async function forgotPassword(email) {
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 25000)
    const res = await fetch(`${currentApiBase}/auth/forgot-password`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }), signal: ctrl.signal,
    })
    clearTimeout(t)
    const data = await res.json().catch(() => ({}))
    if (!res.ok) return { success: false, error: data.error || 'Could not send the reset code.' }
    return { success: true, message: data.message || 'Reset code sent.', devCode: data.devCode }
  } catch (_) {
    return { success: false, error: 'Could not reach the server. Please try again.' }
  }
}

export async function resetPassword(email, code, newPassword) {
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 25000)
    const res = await fetch(`${currentApiBase}/auth/reset-password`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, code, newPassword }), signal: ctrl.signal,
    })
    clearTimeout(t)
    const data = await res.json().catch(() => ({}))
    if (!res.ok) return { success: false, error: data.error || 'Could not reset the password.' }
    return { success: true }
  } catch (_) {
    return { success: false, error: 'Could not reach the server. Please try again.' }
  }
}

export async function getCurrentUser() {
  try { const r = await AsyncStorage.getItem(AUTH_KEY); return r ? JSON.parse(r) : null } catch { return null }
}

export async function logoutUser() {
  try { await AsyncStorage.removeItem(AUTH_KEY) } catch (_) {}
}

// ── AI Analysis ───────────────────────────────────────────────────────────────
const LOCAL_MODEL = {
  Coconut:  { 'High Moisture': 12, 'Medium Moisture': 9,  'Low Moisture': 6  },
  Chilli:   { 'High Moisture': 10, 'Medium Moisture': 7,  'Low Moisture': 4  },
  Dhaal:    { 'High Moisture': 7,  'Medium Moisture': 5,  'Low Moisture': 3  },
  Mango:    { 'High Moisture': 9,  'Medium Moisture': 7,  'Low Moisture': 5  },
  Turmeric: { 'High Moisture': 11, 'Medium Moisture': 8,  'Low Moisture': 6  },
}

export async function analyzeProduct(product, moistureLevel = 'Medium Moisture') {
  const effectiveMoisture = moistureLevel || 'Medium Moisture'
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 3000)
    const res = await fetch(`${currentApiBase}/analyze`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product, moistureLevel: effectiveMoisture }), signal: ctrl.signal,
    })
    clearTimeout(t)
    if (res.ok) {
      const data = await res.json()
      return { success: true, data }
    }
  } catch (_) {}

  // Local calculation fallback
  const hours = LOCAL_MODEL[product]?.[effectiveMoisture] || 8
  const tempRange = product === 'Coconut' ? '45-55°C' : product === 'Chilli' ? '50-60°C' : product === 'Dhaal' ? '40-50°C' : '45-55°C'
  return {
    success: true,
    data: {
      estimatedHours: hours,
      confidence: effectiveMoisture === 'High Moisture' ? 88 : effectiveMoisture === 'Medium Moisture' ? 93 : 96,
      tempRange,
      recommendation: `Optimal drying for ${product} (${effectiveMoisture.toLowerCase()}) is ${tempRange}. Expected ${hours}h under solar exposure.`,
    },
  }
}

// ── Sessions Storage & Sync ───────────────────────────────────────────────────
const SESSIONS_STORAGE_KEY = 'drysense_sessions_store'

async function getStoredSessions() {
  try {
    const val = await AsyncStorage.getItem(SESSIONS_STORAGE_KEY)
    return val ? JSON.parse(val) : []
  } catch (_) {
    return []
  }
}

async function saveStoredSessions(list) {
  try {
    await AsyncStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(list))
  } catch (_) {}
}

export async function fetchSessions() {
  let remoteList = []
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 2500)
    const res = await fetch(`${currentApiBase}/sessions`, { signal: ctrl.signal })
    clearTimeout(t)
    if (res.ok) remoteList = await res.json()
  } catch (_) {}

  const localList = await getStoredSessions()
  // Merge remote and local by id
  const map = new Map()
  for (const s of localList) map.set(s.id, s)
  for (const s of remoteList) map.set(s.id, s)
  const combined = Array.from(map.values()).sort((a, b) => new Date(b.startedAt || 0) - new Date(a.startedAt || 0))
  return { success: true, data: combined }
}

export async function fetchSession(id) {
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 2500)
    const res = await fetch(`${currentApiBase}/sessions/${id}`, { signal: ctrl.signal })
    clearTimeout(t)
    if (res.ok) return { success: true, data: await res.json() }
  } catch (_) {}

  const localList = await getStoredSessions()
  const found = localList.find((x) => x.id === id)
  return { success: !!found, data: found || null }
}

export async function startSession(product, moistureLevel = 'Medium Moisture', estimatedHours = 8) {
  const effectiveMoisture = moistureLevel || 'Medium Moisture'
  let session = null

  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 3000)
    const res = await fetch(`${currentApiBase}/sessions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product, moistureLevel: effectiveMoisture, estimatedHours }),
      signal: ctrl.signal,
    })
    clearTimeout(t)
    if (res.ok) {
      session = await res.json()
    }
  } catch (_) {}

  if (!session) {
    session = {
      id: `sess-${Date.now().toString(36)}`,
      product,
      moistureLevel: effectiveMoisture,
      estimatedHours: Number(estimatedHours) || 8,
      status: 'running',
      startedAt: new Date().toISOString(),
      stoppedAt: null,
      elapsedMs: 0,
      remainingHours: Number(estimatedHours) || 8,
      readingCount: 0,
      readings: [],
    }
  }

  // Update local storage
  const list = await getStoredSessions()
  list.forEach((s) => {
    if (s.status === 'running') {
      s.status = 'stopped'
      s.stoppedAt = s.stoppedAt || new Date().toISOString()
    }
  })
  list.unshift(session)
  await saveStoredSessions(list)

  return { success: true, data: session }
}

export async function stopSession(id) {
  try {
    await fetch(`${currentApiBase}/sessions/${id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'stopped' }),
    }).catch(() => {})
  } catch (_) {}

  const list = await getStoredSessions()
  const s = list.find((x) => x.id === id)
  if (s) {
    s.status = 'stopped'
    s.stoppedAt = s.stoppedAt || new Date().toISOString()
    await saveStoredSessions(list)
  }
  return { success: true, data: s }
}

export async function addReading(sessionId, temperature, humidity) {
  const reading = { recordedAt: new Date().toISOString(), temperature, humidity }
  try {
    fetch(`${currentApiBase}/sessions/${sessionId}/readings`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ temperature, humidity }),
    }).catch(() => {})
  } catch (_) {}

  const list = await getStoredSessions()
  const s = list.find((x) => x.id === sessionId)
  if (s) {
    if (!s.readings) s.readings = []
    s.readings.push(reading)
    s.readingCount = s.readings.length
    await saveStoredSessions(list)
  }
  return { success: true }
}

export async function fetchHealth() {
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 2500)
    const res = await fetch(`${currentApiBase}/health`, { signal: ctrl.signal })
    clearTimeout(t)
    return await res.json()
  } catch (_) {
    return { ok: false }
  }
}

// ── Sensor data (DHT11 sent by the ESP32) ─────────────────────────────────────
export async function fetchSensorData(deviceId = 'esp32-01', limit = 200) {
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 4000)
    const q = new URLSearchParams({ deviceId, limit: String(limit) })
    const res = await fetch(`${currentApiBase}/sensor/data?${q}`, { signal: ctrl.signal })
    clearTimeout(t)
    if (res.ok) return { success: true, data: await res.json() }
    return { success: false, error: `HTTP ${res.status}` }
  } catch (_) {
    return { success: false, error: 'offline' }
  }
}

export async function fetchLatestSensor(deviceId = 'esp32-01') {
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 4000)
    const res = await fetch(`${currentApiBase}/sensor/latest?deviceId=${encodeURIComponent(deviceId)}`, { signal: ctrl.signal })
    clearTimeout(t)
    if (res.ok) return { success: true, data: await res.json() }
    return { success: false, error: `HTTP ${res.status}` }
  } catch (_) {
    return { success: false, error: 'offline' }
  }
}

export async function fetchSensorDevices() {
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 4000)
    const res = await fetch(`${currentApiBase}/sensor/devices`, { signal: ctrl.signal })
    clearTimeout(t)
    if (res.ok) return { success: true, data: await res.json() }
    return { success: false, data: [] }
  } catch (_) {
    return { success: false, data: [] }
  }
}
