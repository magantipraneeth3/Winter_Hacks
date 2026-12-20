import type { Profile } from './exchangeStore'
import { apiBaseUrl } from './apiConfig'

const tokenKey = 'secret-santa-api-token'
const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ?? ''
let persistSession = (() => {
  try { return window.sessionStorage.getItem('secret-santa-session-only') !== 'true' } catch { return true }
})()

function readToken() {
  try { return window.localStorage.getItem(tokenKey) ?? window.sessionStorage.getItem(tokenKey) } catch { return null }
}

function storeToken(token: string) {
  try {
    if (persistSession) {
      window.localStorage.setItem(tokenKey, token)
      window.sessionStorage.removeItem(tokenKey)
    } else {
      window.sessionStorage.setItem(tokenKey, token)
      window.localStorage.removeItem(tokenKey)
    }
  } catch {
    throw Object.assign(new Error('Browser storage is unavailable. Enable storage and try again.'), { code: 'storage_unavailable' })
  }
}

function clearToken() {
  try {
    window.localStorage.removeItem(tokenKey)
    window.sessionStorage.removeItem(tokenKey)
  } catch { /* Storage may be blocked by the browser. */ }
}

export function getAuthConfigurationIssues() {
  return apiBaseUrl ? [] : ['The backend API URL is missing.']
}

export function setAuthSessionPersistence(rememberMe: boolean) {
  persistSession = rememberMe
  try {
    window.sessionStorage.setItem('secret-santa-session-only', rememberMe ? 'false' : 'true')
    const existing = readToken()
    if (existing) storeToken(existing)
  } catch { /* The current browser session can still continue. */ }
}

export function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  return request<T>(path, options)
}

async function request<T>(path: string, options: RequestInit): Promise<T> {
  const baseUrl = apiBaseUrl?.replace(/\/$/, '')
  if (!baseUrl) throw Object.assign(new Error('The backend is not configured yet. Add VITE_API_BASE_URL.'), { code: 'api_not_configured' })
  const headers = new Headers(options.headers)
  const token = readToken()
  if (token) headers.set('authorization', `Bearer ${token}`)
  if (options.body && !headers.has('content-type')) headers.set('content-type', 'application/json')
  let response: Response
  try {
    response = await fetch(`${baseUrl}${path}`, { ...options, headers })
  } catch {
    throw Object.assign(new Error('Could not reach the Secret Santa API. Check your connection and API URL.'), { code: 'api_unavailable' })
  }
  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const details = payload && typeof payload === 'object' ? payload as Record<string, unknown> : {}
    if (response.status === 401) clearToken()
    throw Object.assign(new Error(typeof details.message === 'string' ? details.message : `Request failed (${response.status}).`), {
      code: typeof details.error === 'string' ? details.error : 'api_error',
      status: response.status,
    })
  }
  return payload as T
}

type AuthResponse = { accessToken: string }

export async function signInWithEmail(email: string, password: string) {
  const result = await apiRequest<AuthResponse>('/auth/login', { method: 'POST', body: JSON.stringify({ email: email.trim().toLowerCase(), password }) })
  storeToken(result.accessToken)
}

export async function signUpWithEmail(name: string, email: string, password: string) {
  const result = await apiRequest<{ needsConfirmation: boolean }>('/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ name: name.trim(), email: email.trim().toLowerCase(), password }),
  })
  return result.needsConfirmation
}

export async function confirmEmailSignUp(email: string, confirmationCode: string) {
  await apiRequest('/auth/confirm', { method: 'POST', body: JSON.stringify({ email: email.trim().toLowerCase(), code: confirmationCode.trim() }) })
}

export async function resendEmailSignUpCode(email: string) {
  await apiRequest('/auth/resend', { method: 'POST', body: JSON.stringify({ email: email.trim().toLowerCase() }) })
}

export async function startPasswordReset(email: string) {
  await apiRequest('/auth/forgot', { method: 'POST', body: JSON.stringify({ email: email.trim().toLowerCase() }) })
}

export async function finishPasswordReset(email: string, confirmationCode: string, newPassword: string) {
  await apiRequest('/auth/reset', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim().toLowerCase(), code: confirmationCode.trim(), password: newPassword }),
  })
}

export async function signInWithGoogle(credential: string) {
  if (!googleClientId) throw Object.assign(new Error('Set VITE_GOOGLE_CLIENT_ID and GOOGLE_CLIENT_ID to enable Google sign-in.'), { code: 'provider_disabled' })
  const result = await apiRequest<AuthResponse>('/auth/google', { method: 'POST', body: JSON.stringify({ credential }) })
  storeToken(result.accessToken)
}

export async function signOut() { clearToken() }

export async function getCurrentProfile(): Promise<Profile | null> {
  if (!readToken()) return null
  try {
    return await apiRequest<Profile>('/auth/me')
  } catch (error) {
    if (error && typeof error === 'object' && 'status' in error && error.status === 401) return null
    throw error
  }
}
