import { Amplify } from 'aws-amplify'
import {
  confirmResetPassword,
  confirmSignUp,
  fetchAuthSession,
  fetchUserAttributes,
  getCurrentUser,
  resendSignUpCode,
  resetPassword,
  signIn,
  signInWithRedirect,
  signOut,
  signUp,
  updateUserAttributes,
} from 'aws-amplify/auth'
import { cognitoUserPoolsTokenProvider } from 'aws-amplify/auth/cognito'
import type { Profile } from './exchangeStore'
import { apiBaseUrl } from './apiConfig'

const userPoolId = import.meta.env.VITE_COGNITO_USER_POOL_ID?.trim() ?? ''
const userPoolClientId = import.meta.env.VITE_COGNITO_USER_POOL_CLIENT_ID?.trim() ?? ''
const hostedUiDomain = import.meta.env.VITE_COGNITO_DOMAIN?.trim().replace(/^https?:\/\//, '').replace(/\/$/, '') ?? ''
const hasHostedGoogle = Boolean(hostedUiDomain)

let persistSession = (() => {
  try { return window.sessionStorage.getItem('secret-santa-session-only') !== 'true' } catch { return true }
})()
let configured = false

const authStorage = {
  async getItem(key: string): Promise<string | null> {
    try {
      return window.localStorage.getItem(key) ?? window.sessionStorage.getItem(key)
    } catch {
      return null
    }
  },
  async setItem(key: string, value: string): Promise<void> {
    try {
      if (persistSession) {
        window.localStorage.setItem(key, value)
        window.sessionStorage.removeItem(key)
      } else {
        window.sessionStorage.setItem(key, value)
        window.localStorage.removeItem(key)
      }
    } catch {
      // Browser storage can be unavailable in private or restricted contexts.
    }
  },
  async removeItem(key: string): Promise<void> {
    try {
      window.localStorage.removeItem(key)
      window.sessionStorage.removeItem(key)
    } catch {
      // Ignore storage restrictions during sign-out.
    }
  },
  async clear(): Promise<void> {
    try {
      for (const storage of [window.localStorage, window.sessionStorage]) {
        for (let index = storage.length - 1; index >= 0; index -= 1) {
          const key = storage.key(index)
          if (key && (key.startsWith('CognitoIdentityServiceProvider.') || (userPoolClientId && key.includes(userPoolClientId)))) {
            storage.removeItem(key)
          }
        }
      }
    } catch {
      // Ignore storage restrictions during sign-out.
    }
  },
}

export function configureCognito() {
  if (configured || !userPoolId || !userPoolClientId) return
  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId,
        userPoolClientId,
        loginWith: {
          email: true,
          ...(hasHostedGoogle ? {
            oauth: {
              domain: hostedUiDomain,
              scopes: ['openid', 'email', 'profile'],
              redirectSignIn: [`${window.location.origin}/login`],
              redirectSignOut: [`${window.location.origin}/login`],
              responseType: 'code' as const,
            },
          } : {}),
        },
      },
    },
  })
  cognitoUserPoolsTokenProvider.setKeyValueStorage(authStorage)
  configured = true
}

export function getAuthConfigurationIssues() {
  const issues: string[] = []
  if (!userPoolId || !userPoolClientId) issues.push('Cognito user pool settings are missing.')
  if (!apiBaseUrl) issues.push('The backend API URL is missing.')
  return issues
}

export function setAuthSessionPersistence(rememberMe: boolean) {
  persistSession = rememberMe
  try {
    window.sessionStorage.setItem('secret-santa-session-only', rememberMe ? 'false' : 'true')
  } catch {
    // The current session can still be used if storage is restricted.
  }
}

export function isGoogleConfigured() {
  return hasHostedGoogle
}

export async function signInWithEmail(email: string, password: string) {
  configureCognito()
  const result = await signIn({ username: email.trim().toLowerCase(), password })
  if (!result.isSignedIn) {
    const step = result.nextStep.signInStep
    if (step === 'CONFIRM_SIGN_UP') {
      throw Object.assign(new Error('Confirm your email address before signing in.'), { code: 'user_unconfirmed' })
    }
    throw Object.assign(new Error('Additional sign-in verification is required.'), { code: step })
  }
}

export async function signUpWithEmail(name: string, email: string, password: string) {
  configureCognito()
  const result = await signUp({
    username: email.trim().toLowerCase(),
    password,
    options: { userAttributes: { email: email.trim().toLowerCase(), name: name.trim() } },
  })
  return !result.isSignUpComplete
}

export async function confirmEmailSignUp(email: string, confirmationCode: string) {
  configureCognito()
  await confirmSignUp({ username: email.trim().toLowerCase(), confirmationCode: confirmationCode.trim() })
}

export async function resendEmailSignUpCode(email: string) {
  configureCognito()
  await resendSignUpCode({ username: email.trim().toLowerCase() })
}

export async function startPasswordReset(email: string) {
  configureCognito()
  await resetPassword({ username: email.trim().toLowerCase() })
}

export async function finishPasswordReset(email: string, confirmationCode: string, newPassword: string) {
  configureCognito()
  await confirmResetPassword({
    username: email.trim().toLowerCase(),
    confirmationCode: confirmationCode.trim(),
    newPassword,
  })
}

export async function signInWithGoogle() {
  configureCognito()
  if (!hasHostedGoogle) {
    throw Object.assign(new Error('Google sign-in needs a Google identity provider configured in the Cognito user pool.'), { code: 'google_not_configured' })
  }
  await signInWithRedirect({ provider: 'Google' })
}

export async function signOutOfCognito() {
  configureCognito()
  await signOut({ global: true })
}

export async function getCognitoProfile(): Promise<Profile | null> {
  configureCognito()
  try {
    const [user, attributes] = await Promise.all([getCurrentUser(), fetchUserAttributes()])
    return {
      id: user.userId,
      name: attributes.name?.trim() || attributes.email?.split('@')[0] || 'Secret Santa',
      email: attributes.email ?? '',
      city: '',
      country: '',
      provider: 'email',
      ...(attributes.picture ? { picture: attributes.picture } : {}),
    }
  } catch (error) {
    const code = typeof error === 'object' && error && 'name' in error ? String(error.name) : ''
    if (['UserUnAuthenticatedException', 'NotAuthorizedException', 'UserNotFoundException'].includes(code)) return null
    throw error
  }
}

export async function updateCognitoDisplayName(name: string) {
  configureCognito()
  await updateUserAttributes({ userAttributes: { name: name.trim() } })
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  configureCognito()
  const baseUrl = apiBaseUrl?.replace(/\/$/, '')
  if (!baseUrl) {
    throw Object.assign(new Error('The backend is not configured yet. Add VITE_API_BASE_URL to frontend/.env.'), { code: 'api_not_configured' })
  }
  const session = await fetchAuthSession()
  const token = session.tokens?.idToken?.toString()
  if (!token) throw Object.assign(new Error('Sign in to continue.'), { code: 'not_authenticated' })
  const headers = new Headers(options.headers)
  headers.set('authorization', `Bearer ${token}`)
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
    throw Object.assign(new Error(typeof details.message === 'string' ? details.message : `Request failed (${response.status}).`), {
      code: typeof details.error === 'string' ? details.error : 'api_error',
      status: response.status,
    })
  }
  return payload as T
}
