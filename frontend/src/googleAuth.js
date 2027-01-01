import { Platform } from 'react-native'

// Google Identity Services (web OAuth popup). Set EXPO_PUBLIC_GOOGLE_CLIENT_ID
// in the frontend environment to enable "Continue with Google".
const CLIENT_ID = (process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID || '').trim()
const SCRIPT_SRC = 'https://accounts.google.com/gsi/client'
let scriptPromise = null

export function isGoogleAuthConfigured() {
  return !!CLIENT_ID
}

export function preloadGoogleScript() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return
  loadGoogleScript().catch(() => {})
}

function loadGoogleScript() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') {
    return Promise.reject(new Error('Google sign-in is only available in the web app.'))
  }
  if (typeof window !== 'undefined' && window.google?.accounts?.oauth2) return Promise.resolve()
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${SCRIPT_SRC}"]`)
      if (existing) {
        if (existing.dataset.loaded === 'true' || (typeof window !== 'undefined' && window.google?.accounts?.oauth2)) {
          resolve()
          return
        }
        existing.addEventListener('load', () => resolve(), { once: true })
        existing.addEventListener('error', () => { scriptPromise = null; reject(new Error('Could not load Google sign-in. Check your internet connection.')) }, { once: true })
        return
      }
      const script = document.createElement('script')
      script.src = SCRIPT_SRC
      script.async = true
      script.defer = true
      script.onload = () => { script.dataset.loaded = 'true'; resolve() }
      script.onerror = () => {
        scriptPromise = null
        reject(new Error('Could not load Google sign-in. Check your internet connection.'))
      }
      document.head.appendChild(script)
    })
  }
  return scriptPromise
}

// Opens the Google account chooser popup and resolves with an OAuth access
// token. The backend verifies the token with Google before signing the user in.
export async function getGoogleAccessToken() {
  if (Platform.OS !== 'web') {
    throw new Error('Google sign-in is only available in the web app.')
  }
  if (!CLIENT_ID) {
    throw new Error('Google sign-in is not set up yet. Add EXPO_PUBLIC_GOOGLE_CLIENT_ID to the frontend environment.')
  }
  await loadGoogleScript()
  return new Promise((resolve, reject) => {
    try {
      const client = window.google.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID,
        scope: 'openid email profile',
        callback: (resp) => {
          if (resp && resp.access_token) {
            resolve(resp.access_token)
          } else {
            reject(new Error(resp?.error_description || resp?.error || 'Google sign-in was cancelled.'))
          }
        },
        error_callback: (err) => {
          // User closed the popup or access was denied.
          reject(new Error(err?.message || 'Google sign-in was cancelled.'))
        },
      })
      client.requestAccessToken({ prompt: 'select_account' })
    } catch (e) {
      reject(e)
    }
  })
}
