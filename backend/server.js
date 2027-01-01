import {
  randomUUID, randomBytes, randomInt, scryptSync, timingSafeEqual, createHash,
} from 'node:crypto'
import { createServer } from 'node:http'
import { URL } from 'node:url'
import nodemailer from 'nodemailer'
import { connectMongo, SensorReading, User, PasswordReset, getMongoState } from './db.js'

const port = Number(process.env.PORT || 4000)

// ── Sensor (DHT11) helpers ───────────────────────────────────────────────────
// A DHT11 is considered offline when its last reading is older than this.
const SENSOR_STALE_MS = 45_000

// ── Products & moisture levels ───────────────────────────────────────────────
const PRODUCTS = ['Coconut', 'Chilli', 'Dhaal', 'Mango', 'Turmeric']
const MOISTURE_LEVELS = ['High Moisture', 'Medium Moisture', 'Low Moisture']

// ── Drying time model (hours) ────────────────────────────────────────────────
// Based on product hygroscopicity and solar irradiance averages
const DRYING_MODEL = {
  Coconut:  { 'High Moisture': 12, 'Medium Moisture': 9,  'Low Moisture': 6  },
  Chilli:   { 'High Moisture': 10, 'Medium Moisture': 7,  'Low Moisture': 4  },
  Dhaal:    { 'High Moisture': 7,  'Medium Moisture': 5,  'Low Moisture': 3  },
  Mango:    { 'High Moisture': 9,  'Medium Moisture': 7,  'Low Moisture': 5  },
  Turmeric: { 'High Moisture': 11, 'Medium Moisture': 8,  'Low Moisture': 6  },
}

function analyzeProduct(product, moistureLevel = 'Medium Moisture') {
  const effectiveMoisture = moistureLevel || 'Medium Moisture'
  const hours = DRYING_MODEL[product]?.[effectiveMoisture] || 8
  const tempRange  = product === 'Coconut' ? '45-55°C' : product === 'Chilli' ? '50-60°C' : product === 'Dhaal' ? '40-50°C' : '45-55°C'
  const confidence = effectiveMoisture === 'High Moisture' ? 88 : effectiveMoisture === 'Medium Moisture' ? 93 : 96
  return {
    estimatedHours: hours,
    confidence,
    tempRange,
    recommendation: `Optimal drying temperature for ${product} (${effectiveMoisture.toLowerCase()}) is ${tempRange}. Expected ${hours}h under full solar exposure.`,
  }
}

// ── Auth store (MongoDB when connected, in-memory fallback otherwise) ────────
const memoryUsers = []
const memoryResets = new Map() // email -> { codeHash, attempts, expiresAt }
let mongoSeeded = false
const RESET_TTL_MS = 15 * 60 * 1000
const DEBUG_CODES = ['1', 'true', 'yes'].includes(String(process.env.AUTH_DEBUG_CODES || '').toLowerCase())
const mongoReady = () => getMongoState() === 'connected'

function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(String(password), salt, 64).toString('hex')
  return `scrypt$${salt}$${hash}`
}

function verifyPassword(password, stored) {
  if (!stored || !stored.startsWith('scrypt$')) return false
  const [, salt, hash] = stored.split('$')
  try {
    const expected = Buffer.from(hash, 'hex')
    const actual = scryptSync(String(password), salt, 64)
    return expected.length === actual.length && timingSafeEqual(expected, actual)
  } catch (_) {
    return false
  }
}

function publicUser(u) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role || 'operator',
    provider: u.provider || 'local',
    createdAt: typeof u.createdAt === 'string' ? u.createdAt : new Date(u.createdAt || Date.now()).toISOString(),
  }
}

async function ensureSeedAdmin() {
  const adminEmail = 'admin@drysense.io'
  if (mongoReady()) {
    if (mongoSeeded) return
    try {
      const existing = await User.findOne({ email: adminEmail }).lean()
      if (!existing) {
        await User.create({
          id: 'user-demo-001',
          name: 'Admin',
          email: adminEmail,
          passwordHash: hashPassword('drysense123'),
          provider: 'local',
          role: 'admin',
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
        })
      }
      mongoSeeded = true
    } catch (e) {
      if (e?.code !== 11000) console.error('[auth] seed admin failed:', e.message)
    }
    return
  }
  if (!memoryUsers.find((u) => u.email === adminEmail)) {
    memoryUsers.push({
      id: 'user-demo-001',
      name: 'Admin',
      email: adminEmail,
      passwordHash: hashPassword('drysense123'),
      provider: 'local',
      role: 'admin',
      createdAt: '2026-01-01T00:00:00.000Z',
    })
  }
}

async function findUserByEmail(email) {
  const e = String(email || '').trim().toLowerCase()
  if (!e) return null
  if (mongoReady()) return User.findOne({ email: e }).lean()
  return memoryUsers.find((u) => u.email === e) || null
}

async function createUser({ name, email, passwordHash = null, provider = 'local', role = 'operator' }) {
  const doc = {
    id: randomUUID(),
    name,
    email: String(email).trim().toLowerCase(),
    passwordHash,
    provider,
    role,
    createdAt: new Date().toISOString(),
  }
  if (mongoReady()) {
    const created = await User.create(doc)
    return created.toObject()
  }
  memoryUsers.push(doc)
  return doc
}

async function updateUserPassword(email, passwordHash) {
  const e = String(email).trim().toLowerCase()
  if (mongoReady()) {
    await User.updateOne({ email: e }, { $set: { passwordHash } })
    return
  }
  const u = memoryUsers.find((x) => x.email === e)
  if (u) u.passwordHash = passwordHash
}

// ── Password reset codes ────────────────────────────────────────────────────
const hashCode = (code) => createHash('sha256').update(String(code)).digest('hex')

async function saveResetCode(email, code, ttlMs) {
  const codeHash = hashCode(code)
  const expiresAt = new Date(Date.now() + ttlMs)
  if (mongoReady()) {
    await PasswordReset.deleteMany({ email })
    await PasswordReset.create({ email, codeHash, attempts: 0, expiresAt })
  } else {
    memoryResets.set(email, { codeHash, attempts: 0, expiresAt: expiresAt.getTime() })
  }
}

async function consumeResetCode(email, code) {
  const codeHash = hashCode(code)
  if (mongoReady()) {
    const rec = await PasswordReset.findOne({ email }).sort({ createdAt: -1 })
    if (!rec) return { ok: false, error: 'No reset code found for this email. Please request a new one.' }
    if (rec.expiresAt.getTime() < Date.now()) {
      await PasswordReset.deleteMany({ email })
      return { ok: false, error: 'This reset code has expired. Please request a new one.' }
    }
    if (rec.attempts >= 5) {
      await PasswordReset.deleteMany({ email })
      return { ok: false, error: 'Too many incorrect attempts. Please request a new code.' }
    }
    if (rec.codeHash !== codeHash) {
      rec.attempts += 1
      await rec.save()
      return { ok: false, error: 'Incorrect reset code.' }
    }
    await PasswordReset.deleteMany({ email })
    return { ok: true }
  }
  const rec = memoryResets.get(email)
  if (!rec) return { ok: false, error: 'No reset code found for this email. Please request a new one.' }
  if (rec.expiresAt < Date.now()) {
    memoryResets.delete(email)
    return { ok: false, error: 'This reset code has expired. Please request a new one.' }
  }
  if (rec.attempts >= 5) {
    memoryResets.delete(email)
    return { ok: false, error: 'Too many incorrect attempts. Please request a new code.' }
  }
  if (rec.codeHash !== codeHash) {
    rec.attempts += 1
    return { ok: false, error: 'Incorrect reset code.' }
  }
  memoryResets.delete(email)
  return { ok: true }
}

// ── Email delivery (Resend API or SMTP via nodemailer) ──────────────────────
function getMailConfig() {
  if (process.env.RESEND_API_KEY) return { type: 'resend' }
  if (process.env.SMTP_HOST) return { type: 'smtp' }
  return null
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

async function sendResetEmail({ to, name, code }) {
  const from = process.env.MAIL_FROM || process.env.SMTP_FROM || process.env.RESEND_FROM || 'DrySense <onboarding@resend.dev>'
  const subject = 'Your DrySense password reset code'
  const text = `Hi ${name || 'there'},\n\nYour DrySense password reset code is ${code}.\nIt expires in 15 minutes.\n\nIf you did not request a password reset, you can ignore this email.\n\n— DrySense`
  const html = `<p>Hi ${escapeHtml(name || 'there')},</p><p>Your DrySense password reset code is <b style="font-size:20px;letter-spacing:3px">${code}</b>.</p><p>It expires in 15 minutes.</p><p>If you did not request a password reset, you can ignore this email.</p><p>— DrySense</p>`

  if (process.env.RESEND_API_KEY) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM || from,
        to: [to],
        subject,
        text,
        html,
      }),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      throw new Error(data.message || `Resend API error (${res.status})`)
    }
    return
  }

  const port = Number(process.env.SMTP_PORT || 587)
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  })
  await transporter.sendMail({ from, to, subject, text, html })
}

// ── Google token verification (OAuth2 access token or ID token) ─────────────
async function verifyGoogleAuth({ accessToken, credential }) {
  const expectedAud = String(process.env.GOOGLE_CLIENT_ID || '').trim()
  if (!expectedAud) {
    console.warn('[auth] GOOGLE_CLIENT_ID is not set — Google sign-in is disabled')
    const e = new Error('Google sign-in is temporarily unavailable. Please sign in with your email and password.')
    e.status = 503
    throw e
  }

  if (credential) {
    const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`)
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data.email) {
      const e = new Error('Invalid Google sign-in token. Please try again.')
      e.status = 401
      throw e
    }
    if (String(data.email_verified) !== 'true') {
      const e = new Error('Your Google email address is not verified.')
      e.status = 401
      throw e
    }
    if (data.aud !== expectedAud) {
      const e = new Error('Google sign-in token was issued for a different app.')
      e.status = 401
      throw e
    }
    return {
      email: String(data.email).toLowerCase(),
      name: data.name || String(data.email).split('@')[0],
    }
  }

  if (accessToken) {
    const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`)
    const info = await res.json().catch(() => ({}))
    if (!res.ok || !info.email) {
      const e = new Error('Invalid Google sign-in token. Please try again.')
      e.status = 401
      throw e
    }
    if (String(info.email_verified) !== 'true' && String(info.email_verified) !== '1') {
      const e = new Error('Your Google email address is not verified.')
      e.status = 401
      throw e
    }
    if (info.aud !== expectedAud) {
      const e = new Error('Google sign-in token was issued for a different app.')
      e.status = 401
      throw e
    }
    let name = info.name || info.given_name || ''
    if (!name) {
      try {
        const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${accessToken}` },
        })
        if (userRes.ok) {
          const profile = await userRes.json()
          name = profile.name || profile.given_name || ''
          if (profile.email_verified === false) {
            const e = new Error('Your Google email address is not verified.')
            e.status = 401
            throw e
          }
        }
      } catch (e) {
        if (e?.status) throw e
      }
    }
    return {
      email: String(info.email).toLowerCase(),
      name: name || String(info.email).split('@')[0],
    }
  }

  const e = new Error('Google access token is required')
  e.status = 400
  throw e
}

// ── Drying sessions store ────────────────────────────────────────────────────
const sessions = []

// ── Helpers ──────────────────────────────────────────────────────────────────
function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  })
  res.end(JSON.stringify(payload))
}

function err(res, status, message) { sendJson(res, status, { error: message }) }

async function readBody(req) {
  let body = ''
  for await (const chunk of req) body += chunk
  if (!body) return {}
  try { return JSON.parse(body) } catch { throw new Error('Request body must be valid JSON') }
}

function serializeSession(s, includeReadings = false) {
  const elapsedMs = s.stoppedAt
    ? new Date(s.stoppedAt) - new Date(s.startedAt)
    : s.startedAt ? Date.now() - new Date(s.startedAt) : 0
  const elapsedHours = elapsedMs / 3600000
  const remainingHours = s.status === 'running' ? Math.max(0, s.estimatedHours - elapsedHours) : 0
  const result = {
    id: s.id,
    product: s.product,
    moistureLevel: s.moistureLevel,
    status: s.status,
    estimatedHours: s.estimatedHours,
    startedAt: s.startedAt,
    stoppedAt: s.stoppedAt || null,
    elapsedMs: Math.round(elapsedMs),
    remainingHours: Number(remainingHours.toFixed(2)),
    readingCount: s.readings.length,
  }
  if (includeReadings) result.readings = s.readings
  return result
}

// ── Route handler ────────────────────────────────────────────────────────────
async function handle(req, res) {
  if (req.method === 'OPTIONS') return sendJson(res, 204, {})
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
  const parts = url.pathname.split('/').filter(Boolean)

  // Root — landing/uptime info (public URL: https://drysense-backend-tarun.onrender.com)
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '')) {
    return sendJson(res, 200, {
      ok: true,
      service: 'drysense-backend',
      version: '1.0.0',
      health: '/api/health',
      endpoints: ['/api/health', '/api/options', '/api/analyze', '/api/sessions', '/api/sensor/latest', '/api/device/command'],
    })
  }

  // Health (used by Render health checks + the app's auto-discovery probe)
  if (req.method === 'GET' && url.pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, service: 'drysense-backend', mongo: getMongoState(), timestamp: new Date().toISOString() })
  }

  // Options list
  if (req.method === 'GET' && url.pathname === '/api/options') {
    return sendJson(res, 200, { products: PRODUCTS, moistureLevels: MOISTURE_LEVELS })
  }

  // ── Auth ─────────────────────────────────────────────────────────────────
  if (req.method === 'POST' && url.pathname === '/api/auth/signup') {
    await ensureSeedAdmin()
    const body = await readBody(req)
    const { name, email, password } = body
    if (!name || name.trim().length < 2) return err(res, 400, 'Name must be at least 2 characters')
    if (!email || !email.includes('@')) return err(res, 400, 'A valid email is required')
    if (!password || password.length < 6) return err(res, 400, 'Password must be at least 6 characters')
    const normalEmail = email.trim().toLowerCase()
    if (await findUserByEmail(normalEmail)) return err(res, 409, 'An account with this email already exists')
    try {
      const user = await createUser({
        name: name.trim(),
        email: normalEmail,
        passwordHash: hashPassword(password),
        provider: 'local',
        role: 'operator',
      })
      return sendJson(res, 201, { user: publicUser(user) })
    } catch (e) {
      if (e?.code === 11000) return err(res, 409, 'An account with this email already exists')
      throw e
    }
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/login') {
    await ensureSeedAdmin()
    const body = await readBody(req)
    const { email, password } = body
    if (!email || !password) return err(res, 400, 'email and password are required')
    const u = await findUserByEmail(email)
    if (u && !u.passwordHash) {
      return err(res, 401, 'This account uses Google sign-in. Continue with Google.')
    }
    if (!u || !verifyPassword(password, u.passwordHash)) {
      return err(res, 401, 'Invalid email or password')
    }
    return sendJson(res, 200, { user: publicUser(u) })
  }

  // Google sign-in / sign-up: verifies the Google OAuth token and finds or
  // creates the DrySense account for that verified email address.
  if (req.method === 'POST' && url.pathname === '/api/auth/google') {
    await ensureSeedAdmin()
    const body = await readBody(req)
    try {
      const profile = await verifyGoogleAuth({ accessToken: body.accessToken, credential: body.credential })
      let user = await findUserByEmail(profile.email)
      if (!user) {
        try {
          user = await createUser({
            name: profile.name || profile.email.split('@')[0],
            email: profile.email,
            passwordHash: null,
            provider: 'google',
            role: 'operator',
          })
        } catch (e) {
          if (e?.code === 11000) user = await findUserByEmail(profile.email)
          else throw e
        }
      }
      if (!user) return err(res, 500, 'Could not create your account. Please try again.')
      return sendJson(res, 200, { user: publicUser(user) })
    } catch (e) {
      return err(res, e.status || 401, e.message || 'Google sign-in failed. Please try again.')
    }
  }

  // Request a password reset code by email. Always replies generically so the
  // endpoint cannot be used to discover which emails have accounts.
  if (req.method === 'POST' && url.pathname === '/api/auth/forgot-password') {
    await ensureSeedAdmin()
    const body = await readBody(req)
    const email = String(body.email || '').trim().toLowerCase()
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return err(res, 400, 'A valid email address is required')
    }
    const mailConfig = getMailConfig()
    if (!mailConfig && !DEBUG_CODES) {
      console.warn('[auth] password reset email is not configured — set RESEND_API_KEY or SMTP_*')
      return err(res, 503, 'Password reset is temporarily unavailable. Please try again later.')
    }
    const user = await findUserByEmail(email)
    let devCode
    if (user) {
      const code = String(randomInt(0, 1000000)).padStart(6, '0')
      await saveResetCode(email, code, RESET_TTL_MS)
      if (DEBUG_CODES) {
        devCode = code
        console.log(`[auth] password reset code for ${email}: ${code}`)
      }
      if (mailConfig) {
        try {
          await sendResetEmail({ to: email, name: user.name, code })
        } catch (e) {
          console.error('[auth] reset email failed:', e.message)
          return err(res, 502, 'Could not send the reset email right now. Please try again later.')
        }
      }
    }
    return sendJson(res, 200, {
      ok: true,
      message: 'If an account exists for that email, a 6-digit reset code has been sent.',
      ...(devCode ? { devCode } : {}),
    })
  }

  // Complete a password reset with the emailed 6-digit code.
  if (req.method === 'POST' && url.pathname === '/api/auth/reset-password') {
    await ensureSeedAdmin()
    const body = await readBody(req)
    const email = String(body.email || '').trim().toLowerCase()
    const code = String(body.code || '').trim()
    const newPassword = String(body.newPassword || '')
    if (!email || !code) return err(res, 400, 'Email and reset code are required')
    if (!/^\d{6}$/.test(code)) return err(res, 400, 'Reset code must be 6 digits')
    if (newPassword.length < 6) return err(res, 400, 'New password must be at least 6 characters')
    const user = await findUserByEmail(email)
    if (!user) return err(res, 400, 'Invalid email or reset code')
    const check = await consumeResetCode(email, code)
    if (!check.ok) return err(res, 400, check.error)
    await updateUserPassword(email, hashPassword(newPassword))
    return sendJson(res, 200, { ok: true })
  }

  // ── AI Analysis endpoint ──────────────────────────────────────────────────
  if (req.method === 'POST' && url.pathname === '/api/analyze') {
    const body = await readBody(req)
    const { product } = body
    const moistureLevel = body.moistureLevel || 'Medium Moisture'
    if (!product || !PRODUCTS.includes(product)) return err(res, 400, `product must be one of: ${PRODUCTS.join(', ')}`)
    const analysis = analyzeProduct(product, moistureLevel)
    return sendJson(res, 200, analysis)
  }

  // ── Sessions (drying cycles) ──────────────────────────────────────────────
  if (req.method === 'GET' && url.pathname === '/api/sessions') {
    return sendJson(res, 200, sessions.map((s) => serializeSession(s)))
  }

  if (req.method === 'POST' && url.pathname === '/api/sessions') {
    const body = await readBody(req)
    const { product } = body
    const moistureLevel = body.moistureLevel || 'Medium Moisture'
    if (!product || !PRODUCTS.includes(product)) return err(res, 400, 'Invalid product')
    const estimatedHours = Number(body.estimatedHours) || DRYING_MODEL[product]?.[moistureLevel] || 8
    // Stop any currently running session
    sessions.forEach((s) => { if (s.status === 'running') { s.status = 'stopped'; s.stoppedAt = new Date().toISOString() } })
    const session = {
      id: randomUUID(),
      product,
      moistureLevel,
      estimatedHours,
      status: 'running',
      startedAt: new Date().toISOString(),
      stoppedAt: null,
      readings: [],
    }
    sessions.unshift(session)
    return sendJson(res, 201, serializeSession(session, true))
  }

  if (parts[0] === 'api' && parts[1] === 'sessions' && parts[2]) {
    const session = sessions.find((s) => s.id === parts[2])
    if (!session) return err(res, 404, 'Session not found')

    if (req.method === 'GET' && parts.length === 3) {
      return sendJson(res, 200, serializeSession(session, true))
    }

    if (req.method === 'PATCH' && parts.length === 3) {
      const body = await readBody(req)
      if (body.status === 'stopped' || body.status === 'completed') {
        session.status = body.status
        session.stoppedAt = new Date().toISOString()
        return sendJson(res, 200, serializeSession(session))
      }
      return err(res, 400, 'status must be stopped or completed')
    }

    if (req.method === 'POST' && parts[3] === 'readings') {
      const body = await readBody(req)
      const { temperature, humidity } = body
      if (typeof temperature !== 'number' || typeof humidity !== 'number') {
        return err(res, 400, 'temperature and humidity must be numbers')
      }
      const reading = { recordedAt: new Date().toISOString(), temperature, humidity }
      session.readings.push(reading)
      return sendJson(res, 201, reading)
    }
  }

  // ── Sensor data (DHT11 from ESP32) ────────────────────────────────────────
  // ESP32 pushes readings: POST /api/sensor/data {temperature, humidity, deviceId?}
  if (req.method === 'POST' && url.pathname === '/api/sensor/data') {
    if (getMongoState() !== 'connected') {
      return err(res, 503, 'Sensor storage is not available (database not connected)')
    }
    const body = await readBody(req)
    const temperature = Number(body.temperature)
    const humidity = Number(body.humidity)
    const deviceId = typeof body.deviceId === 'string' && body.deviceId ? body.deviceId.slice(0, 64) : 'esp32-01'
    if (!Number.isFinite(temperature) || !Number.isFinite(humidity)) {
      return err(res, 400, 'temperature and humidity must be numbers')
    }
    // DHT11 plausible range sanity check
    if (temperature < -40 || temperature > 80) return err(res, 400, 'temperature out of DHT11 range (-40..80°C)')
    if (humidity < 0 || humidity > 100) return err(res, 400, 'humidity out of range (0..100%)')
    // Fabricated timestamps are accepted (e.g. the device sends buffered data)
    let recordedAt = new Date()
    if (body.recordedAt) {
      const parsed = new Date(body.recordedAt)
      if (!Number.isNaN(parsed.getTime())) recordedAt = parsed
    }
    const reading = await SensorReading.create({ deviceId, temperature, humidity, recordedAt })
    return sendJson(res, 201, {
      id: String(reading._id),
      deviceId: reading.deviceId,
      temperature: reading.temperature,
      humidity: reading.humidity,
      recordedAt: reading.recordedAt,
    })
  }

  // Fetch readings for graphs/history: GET /api/sensor/data?deviceId=&limit=&since=
  if (req.method === 'GET' && url.pathname === '/api/sensor/data') {
    if (getMongoState() !== 'connected') {
      return err(res, 503, 'Sensor storage is not available (database not connected)')
    }
    const deviceId = url.searchParams.get('deviceId')
    const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 200, 1), 1000)
    const since = url.searchParams.get('since') ? new Date(url.searchParams.get('since')) : null
    const query = {}
    if (deviceId) query.deviceId = deviceId
    if (since && !Number.isNaN(since.getTime())) query.recordedAt = { $gte: since }
    const readings = await SensorReading.find(query).sort({ recordedAt: -1 }).limit(limit).lean()
    return sendJson(res, 200, readings.map((r) => ({
      id: String(r._id),
      deviceId: r.deviceId,
      temperature: r.temperature,
      humidity: r.humidity,
      recordedAt: new Date(r.recordedAt).toISOString(),
    })).reverse())
  }

  // Latest reading + device online status: GET /api/sensor/latest
  if (req.method === 'GET' && url.pathname === '/api/sensor/latest') {
    const state = getMongoState()
    if (state !== 'connected') {
      return sendJson(res, 200, { available: false, database: state })
    }
    const deviceId = url.searchParams.get('deviceId') || 'esp32-01'
    const latest = await SensorReading.findOne({ deviceId }).sort({ recordedAt: -1 }).lean()
    if (!latest) return sendJson(res, 200, { available: true, deviceId, reading: null, online: false })
    const ageMs = Date.now() - new Date(latest.recordedAt).getTime()
    return sendJson(res, 200, {
      available: true,
      deviceId,
      reading: {
        id: String(latest._id),
        deviceId: latest.deviceId,
        temperature: latest.temperature,
        humidity: latest.humidity,
        recordedAt: new Date(latest.recordedAt).toISOString(),
      },
      online: ageMs <= SENSOR_STALE_MS,
      ageMs,
    })
  }

  // Devices that have ever reported: GET /api/sensor/devices
  if (req.method === 'GET' && url.pathname === '/api/sensor/devices') {
    const state = getMongoState()
    if (state !== 'connected') return sendJson(res, 200, [])
    const devices = await SensorReading.aggregate([
      { $group: { _id: '$deviceId', count: { $sum: 1 }, lastSeen: { $max: '$recordedAt' } } },
      { $sort: { lastSeen: -1 } },
    ])
    return sendJson(res, 200, devices.map((d) => ({
      deviceId: d._id,
      readingCount: d.count,
      lastSeen: new Date(d.lastSeen).toISOString(),
    })))
  }

  // ── Device command (ESP32 polls this) ─────────────────────────────────────
  // The drying control loop only runs while a session is active in the app:
  // Start button → POST /api/sessions (status=running) → device runs.
  // Stop button  → PATCH /api/sessions/:id (status=stopped) → device stops.
  if (req.method === 'GET' && url.pathname === '/api/device/command') {
    const running = sessions.find((s) => s.status === 'running')
    return sendJson(res, 200, {
      running: !!running,
      sessionId: running ? running.id : null,
      product: running ? running.product : null,
      estimatedHours: running ? running.estimatedHours : null,
    })
  }

  return err(res, 404, 'Route not found')
}

createServer((req, res) => {
  handle(req, res).catch((e) => err(res, 400, e.message))
}).listen(port, () => {
  console.log(`DrySense backend listening on http://localhost:${port}`)
})

// Connect to MongoDB (sensor storage + user accounts) shortly after startup
ensureSeedAdmin()
connectMongo().then((ok) => { if (ok) ensureSeedAdmin() })
