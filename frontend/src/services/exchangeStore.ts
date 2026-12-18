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
  registrationOpen: boolean
  createdAt: string
  participants: Participant[]
  assignments: Record<string, string> | null
}

export type AppData = {
  profile: Profile | null
  exchanges: Exchange[]
}

export const STORAGE_KEY = 'secret-santa-app-v1'
const GOOGLE_DISPLAY_NAMES_KEY = 'secret-santa-display-names-v1'
const REGISTERED_USERS_KEY = 'secret-santa-registered-users-v1'
const PENDING_GOOGLE_AUTH_KEY = 'secret-santa-pending-google-auth-v1'
const POST_LOGIN_REDIRECT_KEY = 'secret-santa-post-login-redirect-v1'
const OAUTH_PENDING_TTL_MS = 15 * 60 * 1000

export type AuthIntent = 'signin' | 'signup'

export type PendingGoogleAuth = {
  name: string
  intent: AuthIntent
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function hasProfileFields(value: Record<string, unknown>) {
  return typeof value.id === 'string' && Boolean(value.id.trim())
    && typeof value.name === 'string' && Boolean(value.name.trim())
    && typeof value.email === 'string'
    && typeof value.city === 'string'
    && typeof value.country === 'string'
    && (value.provider === undefined || ['google', 'email'].includes(String(value.provider)))
    && (value.picture === undefined || typeof value.picture === 'string')
}

function isWishlistItem(value: unknown): value is WishlistItem {
  return isRecord(value)
    && typeof value.id === 'string'
    && typeof value.name === 'string'
    && typeof value.url === 'string'
    && typeof value.price === 'string'
    && typeof value.description === 'string'
}

function isParticipant(value: unknown): value is Participant {
  return isRecord(value)
    && hasProfileFields(value)
    && typeof value.joinedAt === 'string'
    && Array.isArray(value.exclusions)
    && value.exclusions.every((id) => typeof id === 'string')
    && Array.isArray(value.wishlist)
    && value.wishlist.every(isWishlistItem)
    && typeof value.preferences === 'string'
    && typeof value.note === 'string'
    && (value.revealedAt === undefined || typeof value.revealedAt === 'string')
}

function isExchange(value: unknown): value is Exchange {
  if (!isRecord(value)) return false
  const validParticipants = Array.isArray(value.participants)
    && value.participants.every(isParticipant)
    && new Set(value.participants.map((person) => person.id)).size === value.participants.length

  return typeof value.id === 'string' && Boolean(value.id.trim())
    && typeof value.code === 'string' && Boolean(value.code.trim())
    && typeof value.name === 'string' && Boolean(value.name.trim())
    && typeof value.organizerId === 'string' && Boolean(value.organizerId.trim())
    && typeof value.organizerName === 'string'
    && typeof value.organizerEmail === 'string'
    && typeof value.budgetMin === 'number' && Number.isFinite(value.budgetMin) && value.budgetMin > 0
    && typeof value.budgetMax === 'number' && Number.isFinite(value.budgetMax) && value.budgetMax >= value.budgetMin
    && ['INR', 'USD', 'EUR', 'GBP'].includes(String(value.currency))
    && typeof value.date === 'string' && Boolean(value.date)
    && typeof value.deadline === 'string' && Boolean(value.deadline)
    && typeof value.description === 'string'
    && typeof value.city === 'string'
    && typeof value.participantLimit === 'number' && Number.isInteger(value.participantLimit) && value.participantLimit >= 2
    && typeof value.registrationOpen === 'boolean'
    && typeof value.createdAt === 'string'
    && validParticipants
    && (value.assignments === null || (
      isRecord(value.assignments)
      && Object.values(value.assignments).every((id) => typeof id === 'string')
    ))
}

export function newId() {
  return crypto.randomUUID()
}

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase()
}

export function loadExchanges(): Exchange[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const value: unknown = JSON.parse(raw)
    if (!isRecord(value) || !Array.isArray(value.exchanges)) {
      console.warn('Stored Secret Santa exchanges had an invalid format; resetting corrupted data.')
      localStorage.removeItem(STORAGE_KEY)
      return []
    }
    const valid = value.exchanges.filter(isExchange)
    if (valid.length !== value.exchanges.length) {
      console.warn('Filtered out corrupted exchange entries from stored data.')
    }
    return valid
  } catch (error) {
    console.warn('Could not read saved Secret Santa exchanges; recovering with an empty list.', error)
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {
      // Ignore storage removal errors in restricted environments.
    }
    return []
  }
}

export function getGoogleDisplayName(userId: string): string | null {
  try {
    const raw = localStorage.getItem(GOOGLE_DISPLAY_NAMES_KEY)
    if (!raw) return null
    const map: unknown = JSON.parse(raw)
    if (!isRecord(map)) return null
    const value = map[userId]
    return typeof value === 'string' && value.trim() ? value.trim() : null
  } catch {
    return null
  }
}

export function setGoogleDisplayName(userId: string, name: string) {
  const trimmed = name.trim()
  if (!trimmed) return
  try {
    const raw = localStorage.getItem(GOOGLE_DISPLAY_NAMES_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : {}
    const current = isRecord(parsed) ? parsed : {}
    localStorage.setItem(GOOGLE_DISPLAY_NAMES_KEY, JSON.stringify({ ...current, [userId]: trimmed }))
  } catch {
    // Non-fatal: display name override won't persist if storage is unavailable.
  }
}

export function isGoogleUserRegistered(userId: string): boolean {
  try {
    const raw = localStorage.getItem(REGISTERED_USERS_KEY)
    if (!raw) return false
    const list: unknown = JSON.parse(raw)
    return Array.isArray(list) && list.includes(userId)
  } catch {
    return false
  }
}

export function markGoogleUserRegistered(userId: string) {
  if (!userId.trim()) return
  try {
    const raw = localStorage.getItem(REGISTERED_USERS_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    const current = Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
    if (!current.includes(userId)) {
      localStorage.setItem(REGISTERED_USERS_KEY, JSON.stringify([...current, userId]))
    }
  } catch {
    // Ignore storage restrictions.
  }
}

export function setPendingGoogleAuth(name: string, intent: AuthIntent) {
  const trimmed = name.trim()
  try {
    if (trimmed) {
      localStorage.setItem(PENDING_GOOGLE_AUTH_KEY, JSON.stringify({ name: trimmed, intent, ts: Date.now() }))
    } else {
      localStorage.removeItem(PENDING_GOOGLE_AUTH_KEY)
    }
  } catch {
    // Ignore storage restrictions.
  }
}

export function clearPendingGoogleAuth() {
  try {
    localStorage.removeItem(PENDING_GOOGLE_AUTH_KEY)
  } catch {
    // Ignore storage restrictions.
  }
}

export function consumePendingGoogleAuth(): PendingGoogleAuth | null {
  try {
    const raw = localStorage.getItem(PENDING_GOOGLE_AUTH_KEY)
    localStorage.removeItem(PENDING_GOOGLE_AUTH_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || typeof parsed.name !== 'string' || typeof parsed.ts !== 'number') {
      return null
    }
    if (Date.now() - parsed.ts > OAUTH_PENDING_TTL_MS) return null
    const name = parsed.name.trim()
    if (!name) return null
    const intent: AuthIntent = parsed.intent === 'signup' ? 'signup' : 'signin'
    return { name, intent }
  } catch {
    return null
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
    // Ignore storage restrictions.
  }
}

export function consumePostLoginRedirect(): string | null {
  try {
    const raw = localStorage.getItem(POST_LOGIN_REDIRECT_KEY)
    localStorage.removeItem(POST_LOGIN_REDIRECT_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || typeof parsed.path !== 'string' || typeof parsed.ts !== 'number') {
      return null
    }
    if (Date.now() - parsed.ts > OAUTH_PENDING_TTL_MS) return null
    return parsed.path.startsWith('/') && !parsed.path.startsWith('/login') ? parsed.path : null
  } catch {
    return null
  }
}

export function loadAppData(): AppData {
  return {
    profile: null,
    exchanges: loadExchanges(),
  }
}

export function saveAppData(data: AppData) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ profile: null, exchanges: data.exchanges }))
  } catch (error) {
    console.error('Could not save Secret Santa data to this browser.', error)
    throw new Error('Your browser could not save this change. Check available storage and try again.')
  }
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

export function generateCode(existing: string[]) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let code = ''
  do {
    code = Array.from({ length: 8 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('')
  } while (existing.includes(code))
  return code
}

export function generateAssignments(participants: Participant[]): Record<string, string> | null {
  if (participants.length < 2) return null

  const ids = participants.map(({ id }) => id)
  if (new Set(ids).size !== ids.length) return null
  const forbidden = new Map(participants.map((person) => [
    person.id,
    new Set([person.id, ...person.exclusions]),
  ]))
  const shuffled = (values: string[]) => {
    const result = [...values]
    for (let index = result.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(Math.random() * (index + 1))
      ;[result[index], result[swap]] = [result[swap], result[index]]
    }
    return result
  }
  const recipientToGiver = new Map<string, string>()
  const assign = (giver: string, visited: Set<string>): boolean => {
    const candidates = shuffled(ids.filter((recipient) => !forbidden.get(giver)?.has(recipient)))
    for (const recipient of candidates) {
      if (visited.has(recipient)) continue
      visited.add(recipient)
      const previousGiver = recipientToGiver.get(recipient)
      if (!previousGiver || assign(previousGiver, visited)) {
        recipientToGiver.set(recipient, giver)
        return true
      }
    }
    return false
  }

  for (const giver of shuffled(ids)) {
    if (!assign(giver, new Set())) return null
  }

  return Object.fromEntries([...recipientToGiver].map(([recipient, giver]) => [giver, recipient]))
}
