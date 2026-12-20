import { apiRequest } from './cognito'
import type { Exchange, Participant, WishlistItem } from './exchangeStore'

type BackendExchange = Omit<Exchange, 'assignments'> & {
  participantCount?: number
  drawReady: boolean
  drawVersion: number | null
  participants: Participant[]
}

export type InvitationPreview = {
  id: string
  code: string
  name: string
  organizerName: string
  city: string
  date: string
  participantCount: number
  participantLimit: number
  registrationOpen: boolean
  drawReady: boolean
}

export type AssignmentResult = {
  drawReady: boolean
  revealed: boolean
  drawVersion?: number
  recipient?: Pick<Participant, 'id' | 'name' | 'email' | 'city' | 'country' | 'wishlist' | 'preferences' | 'note'>
}

function mapExchange(value: BackendExchange): Exchange {
  return {
    ...value,
    assignments: value.drawReady ? {} : null,
    participants: value.participants.map((person) => ({
      ...person,
      email: person.email ?? '',
      country: person.country ?? '',
      joinedAt: person.joinedAt ?? '',
      exclusions: person.exclusions ?? [],
      wishlist: person.wishlist ?? [],
      wishlistCount: person.wishlistCount ?? person.wishlist?.length ?? 0,
      preferences: person.preferences ?? '',
      note: person.note ?? '',
    })),
  }
}

export async function listExchanges() {
  const result = await apiRequest<{ exchanges: BackendExchange[] }>('/exchanges')
  return result.exchanges.map(mapExchange)
}

export async function getExchange(id: string) {
  return mapExchange(await apiRequest<BackendExchange>(`/exchanges/${encodeURIComponent(id)}`))
}

export async function lookupExchange(code: string) {
  return apiRequest<InvitationPreview>(`/join?code=${encodeURIComponent(code.trim().toUpperCase())}`)
}

export async function createExchange(input: Pick<Exchange,
  'name' | 'budgetMin' | 'budgetMax' | 'currency' | 'date' | 'deadline' | 'description' | 'city' | 'participantLimit'
> & { organizerCity: string }) {
  return mapExchange(await apiRequest<BackendExchange>('/exchanges', {
    method: 'POST',
    body: JSON.stringify(input),
  }))
}

export async function joinExchange(code: string, city: string, country: string) {
  return mapExchange(await apiRequest<BackendExchange>('/join', {
    method: 'POST',
    body: JSON.stringify({ code: code.trim().toUpperCase(), city, country }),
  }))
}

export async function patchExchange(id: string, update: Partial<Pick<Exchange,
  'name' | 'budgetMin' | 'budgetMax' | 'currency' | 'date' | 'deadline' | 'description' | 'city' | 'participantLimit' | 'registrationOpen'
>>) {
  return mapExchange(await apiRequest<BackendExchange>(`/exchanges/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(update),
  }))
}

export async function removeExchange(id: string) {
  await apiRequest<{ deleted: boolean }>(`/exchanges/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function removeParticipant(id: string, participantId: string) {
  await apiRequest<{ removed: boolean; rematched: boolean; drawVersion: number | null }>(
    `/exchanges/${encodeURIComponent(id)}/participants/${encodeURIComponent(participantId)}`,
    { method: 'DELETE' },
  )
  return getExchange(id)
}

export async function leaveExchange(id: string) {
  await apiRequest<{ left: boolean }>(`/exchanges/${encodeURIComponent(id)}/leave`, { method: 'POST' })
}

export async function saveMyDetails(id: string, update: Pick<Participant, 'city' | 'country' | 'preferences' | 'note' | 'exclusions'>) {
  return mapExchange(await apiRequest<BackendExchange>(`/exchanges/${encodeURIComponent(id)}/me`, {
    method: 'PUT',
    body: JSON.stringify(update),
  }))
}

export async function saveWishlist(id: string, items: WishlistItem[]) {
  return mapExchange(await apiRequest<BackendExchange>(`/exchanges/${encodeURIComponent(id)}/me/wishlist`, {
    method: 'PUT',
    body: JSON.stringify({ items }),
  }))
}

export async function runDraw(id: string) {
  await apiRequest<{ drawReady: boolean; drawVersion: number }>(`/exchanges/${encodeURIComponent(id)}/draw`, { method: 'POST' })
  return getExchange(id)
}

export async function getAssignment(id: string) {
  return apiRequest<AssignmentResult>(`/exchanges/${encodeURIComponent(id)}/assignment`)
}

export async function revealAssignment(id: string) {
  return apiRequest<AssignmentResult>(`/exchanges/${encodeURIComponent(id)}/assignment/reveal`, { method: 'POST' })
}

export async function updateProfile(name: string) {
  return apiRequest<{ id: string; name: string }>('/profile', {
    method: 'PATCH',
    body: JSON.stringify({ name }),
  })
}

