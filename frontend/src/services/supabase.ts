import { createClient } from '@supabase/supabase-js'

function cleanEnvValue(value: string | undefined) {
  return (value ?? '').trim().replace(/^['"]|['"]$/g, '')
}

const supabaseUrl = cleanEnvValue(import.meta.env.VITE_SUPABASE_URL)
const supabaseAnonKey = cleanEnvValue(import.meta.env.VITE_SUPABASE_ANON_KEY)

function isValidSupabaseUrl(value: string) {
  if (!value || value.includes('your-project.supabase.co')) return false
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

const isValidAnonKey = Boolean(
  supabaseAnonKey && !supabaseAnonKey.includes('your-supabase-anon-key'),
)

export function getAuthConfigurationIssues(): string[] {
  const issues: string[] = []
  if (!isValidSupabaseUrl(supabaseUrl)) {
    issues.push('VITE_SUPABASE_URL is missing or still set to the placeholder value.')
  }
  if (!isValidAnonKey) {
    issues.push('VITE_SUPABASE_ANON_KEY is missing or still set to the placeholder value.')
  }
  return issues
}

const SESSION_ONLY_KEY = 'secret-santa-session-only'

function shouldPersistAuthSession() {
  try {
    return window.sessionStorage.getItem(SESSION_ONLY_KEY) !== 'true'
  } catch {
    return true
  }
}

let persistAuthSession = shouldPersistAuthSession()

export function setAuthSessionPersistence(rememberMe: boolean) {
  persistAuthSession = rememberMe
  try {
    if (rememberMe) window.sessionStorage.removeItem(SESSION_ONLY_KEY)
    else window.sessionStorage.setItem(SESSION_ONLY_KEY, 'true')
  } catch {
    // Session persistence still follows the available browser storage.
  }
}

const authStorage = {
  getItem(key: string) {
    try {
      return window.localStorage.getItem(key) ?? window.sessionStorage.getItem(key)
    } catch {
      return null
    }
  },
  setItem(key: string, value: string) {
    try {
      if (persistAuthSession) {
        window.localStorage.setItem(key, value)
        window.sessionStorage.removeItem(key)
      } else {
        window.sessionStorage.setItem(key, value)
        window.localStorage.removeItem(key)
      }
    } catch {
      // Ignore storage quota or restricted-mode errors.
    }
  },
  removeItem(key: string) {
    try {
      window.localStorage.removeItem(key)
      window.sessionStorage.removeItem(key)
    } catch {
      // Ignore storage errors.
    }
  },
}

export const isSupabaseConfigured = isValidSupabaseUrl(supabaseUrl) && isValidAnonKey

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        flowType: 'pkce',
        storage: authStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null

export class AuthUnavailableError extends Error {
  readonly code = 'auth_not_configured'

  constructor() {
    super('Google authentication is not configured.')
    this.name = 'AuthUnavailableError'
  }
}

export function requireSupabase() {
  if (!supabase) throw new AuthUnavailableError()
  return supabase
}
