export type Profile = {
  id: string
  name: string
  email: string
  city: string
  country: string
  provider?: 'google' | 'email'
  picture?: string
}

export type WishlistItem = {
  id: string
  name: string
  url: string
  price: string
  description: string
}

export type Participant = Profile & {
  joinedAt: string
  exclusions: string[]
  wishlist: WishlistItem[]
  wishlistCount?: number
  preferences: string
  note: string
  revealedAt?: string
}

export type Exchange = {
  id: string
  code: string
  name: string
  organizerId: string
  organizerName: string
  organizerEmail: string
  budgetMin: number
  budgetMax: number
  currency: 'INR' | 'USD' | 'EUR' | 'GBP'
  date: string
  deadline: string
  description: string
  city: string
  participantLimit: number
  participantCount?: number
  registrationOpen: boolean
  createdAt: string
  participants: Participant[]
  /** Empty object means the draw exists; actual assignment IDs stay on the server. */
  assignments: Record<string, string> | null
}

export type AppData = {
  profile: Profile | null
  exchanges: Exchange[]
}

const POST_LOGIN_REDIRECT_KEY = 'secret-santa-post-login-redirect-v1'
const REDIRECT_TTL_MS = 15 * 60 * 1000

export type AuthIntent = 'signin' | 'signup'

export function newId() {
  return crypto.randomUUID()
}

export function makeParticipant(profile: Profile): Participant {
  return {
    ...profile,
    joinedAt: new Date().toISOString(),
    exclusions: [],
    wishlist: [],
    preferences: '',
    note: '',
  }
}

export function setPostLoginRedirect(path: string | null) {
  try {
    if (path && path.startsWith('/') && !path.startsWith('/login')) {
      localStorage.setItem(POST_LOGIN_REDIRECT_KEY, JSON.stringify({ path, ts: Date.now() }))
    } else {
      localStorage.removeItem(POST_LOGIN_REDIRECT_KEY)
    }
  } catch {
    // Redirect state is optional when storage is unavailable.
  }
}

export function consumePostLoginRedirect(): string | null {
  try {
    const raw = localStorage.getItem(POST_LOGIN_REDIRECT_KEY)
    localStorage.removeItem(POST_LOGIN_REDIRECT_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const value = parsed as Record<string, unknown>
    if (typeof value.path !== 'string' || typeof value.ts !== 'number' || Date.now() - value.ts > REDIRECT_TTL_MS) return null
    return value.path.startsWith('/') && !value.path.startsWith('/login') ? value.path : null
  } catch {
    return null
  }
}
