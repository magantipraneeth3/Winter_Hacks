import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import {
  clearPendingGoogleAuth,
  generateCode,
  getGoogleDisplayName,
  loadAppData,
  loadExchanges,
  saveAppData,
  setGoogleDisplayName,
  setPostLoginRedirect,
  STORAGE_KEY,
  type AppData,
  type Exchange,
  type Participant,
  type Profile,
} from './exchangeStore'
import { AppDataContext, type AuthNoticeState } from './appData'
import { getAuthConfigurationIssues, requireSupabase, setAuthSessionPersistence, supabase } from './supabase'

function sameValue(left: unknown, right: unknown) {
  return JSON.stringify(left) === JSON.stringify(right)
}

function isValidDraw(assignments: Record<string, string>, exchange: Exchange) {
  const participantIds = exchange.participants.map(({ id }) => id)
  const recipients = Object.values(assignments)
  return participantIds.length >= 2
    && Object.keys(assignments).length === participantIds.length
    && participantIds.every((id) => Object.hasOwn(assignments, id))
    && recipients.length === new Set(recipients).size
    && participantIds.every((giver) => {
      const recipient = assignments[giver]
      const participant = exchange.participants.find(({ id }) => id === giver)
      return participantIds.includes(recipient)
        && recipient !== giver
        && !participant?.exclusions.includes(recipient)
    })
}

function formatOAuthError(errorCode: string, description: string) {
  const combined = `${errorCode} ${description}`.toLowerCase()
  if (combined.includes('access_denied') || combined.includes('cancel') || combined.includes('denied')) {
    return 'Google sign-in was cancelled. Please try again.'
  }
  if (combined.includes('provider_disabled') || combined.includes('unsupported_provider')) {
    return 'Google sign-in is not enabled in the authentication provider configuration.'
  }
  if (combined.includes('redirect_uri') || combined.includes('redirect')) {
    return 'Google sign-in redirect URL is misconfigured. Check your authorized redirect URIs.'
  }
  if (description.trim()) {
    return `Google sign-in failed: ${description.trim()}`
  }
  return 'Google sign-in could not be completed. Please try again.'
}

function extractOAuthCallbackError(): string {
  try {
    const url = new URL(window.location.href)
    const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''))
    const error = url.searchParams.get('error') ?? hashParams.get('error') ?? ''
    const errorCode = url.searchParams.get('error_code') ?? hashParams.get('error_code') ?? ''
    const description = url.searchParams.get('error_description') ?? hashParams.get('error_description') ?? ''

    if (!error && !errorCode && !description) return ''

    clearPendingGoogleAuth()
    setPostLoginRedirect(null)

    url.searchParams.delete('error')
    url.searchParams.delete('error_code')
    url.searchParams.delete('error_description')
    if (hashParams.has('error') || hashParams.has('error_code') || hashParams.has('error_description')) {
      hashParams.delete('error')
      hashParams.delete('error_code')
      hashParams.delete('error_description')
      const remainingHash = hashParams.toString()
      url.hash = remainingHash ? `#${remainingHash}` : ''
    }
    window.history.replaceState(window.history.state, '', url.toString())

    return formatOAuthError(errorCode || error, description)
  } catch {
    return ''
  }
}

function profileFromUser(user: User | null, customDisplayName?: string | null): Profile | null {
  if (!user?.id) return null
  const metadata = user.user_metadata ?? {}
  const metadataName = [
    metadata.app_display_name,
    metadata.full_name,
    metadata.name,
    metadata.display_name,
  ]
    .find((value): value is string => typeof value === 'string' && Boolean(value.trim()))
    ?.trim()
  const name = customDisplayName?.trim() || metadataName || user.email?.split('@')[0] || 'Secret Santa'
  const picture = typeof metadata.avatar_url === 'string'
    ? metadata.avatar_url
    : typeof metadata.picture === 'string' ? metadata.picture : undefined

  return {
    id: user.id,
    name,
    email: user.email ?? '',
    city: '',
    country: '',
    provider: user.app_metadata?.provider === 'google' ? 'google' : 'email',
    ...(picture ? { picture } : {}),
  }
}

function syncUserNameInExchanges(exchanges: Exchange[], userId: string, displayName: string): Exchange[] {
  let changed = false
  const updated = exchanges.map((exchange) => {
    const isOrganizer = exchange.organizerId === userId && exchange.organizerName !== displayName
    let participantChanged = false
    const nextParticipants = exchange.participants.map((person) => {
      if (person.id === userId && person.name !== displayName) {
        participantChanged = true
        return { ...person, name: displayName }
      }
      return person
    })
    if (!isOrganizer && !participantChanged) return exchange
    changed = true
    return {
      ...exchange,
      organizerName: isOrganizer ? displayName : exchange.organizerName,
      participants: participantChanged ? nextParticipants : exchange.participants,
    }
  })
  return changed ? updated : exchanges
}

function scrubRemovedParticipantExclusions(participants: Participant[], removedIds: Set<string>) {
  if (removedIds.size === 0) return participants
  return participants.map((person) => {
    const filtered = person.exclusions.filter((id) => !removedIds.has(id))
    return filtered.length === person.exclusions.length ? person : { ...person, exclusions: filtered }
  })
}

function isParticipantUpdateAllowed(existing: Exchange, next: Exchange, userId: string) {
  const existingUser = existing.participants.find(({ id }) => id === userId)
  const nextUser = next.participants.find(({ id }) => id === userId)
  if (!existingUser || !sameValue({ ...existing, participants: [] }, { ...next, participants: [] })) return false

  const participantIds = existing.participants.map(({ id }) => id)
  const nextIds = next.participants.map(({ id }) => id)
  const leaving = nextIds.length === participantIds.length - 1 && !nextUser
    && participantIds.filter((id) => id !== userId).every((id) => nextIds.includes(id))
  if (leaving) {
    if (!existing.registrationOpen || existing.assignments || existing.organizerId === userId) return false
    const expectedOthers = scrubRemovedParticipantExclusions(
      existing.participants.filter(({ id }) => id !== userId),
      new Set([userId]),
    )
    return sameValue(expectedOthers, next.participants)
  }

  const otherParticipants = existing.participants.filter(({ id }) => id !== userId)
  if (!sameValue(otherParticipants, next.participants.filter(({ id }) => id !== userId))) return false
  if (!nextUser || !sameValue(existingUser.id, nextUser.id)) return false

  const allowedFields: Array<keyof Participant> = existing.assignments
    ? ['wishlist', 'preferences', 'note', 'city', 'country', 'revealedAt']
    : ['wishlist', 'preferences', 'note', 'city', 'country', 'exclusions']
  const stableExisting = { ...existingUser }
  const stableNext = { ...nextUser }
  for (const field of allowedFields) {
    delete stableExisting[field]
    delete stableNext[field]
  }
  if (!sameValue(stableExisting, stableNext)) return false
  if (existing.assignments) {
    if (existingUser.revealedAt && nextUser.revealedAt !== existingUser.revealedAt) return false
    return true
  }
  return nextUser.exclusions.every((id) => id !== userId && existing.participants.some((person) => person.id === id))
}

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [authError, setAuthError] = useState(extractOAuthCallbackError)
  const [authNotice, setAuthNotice] = useState<AuthNoticeState | null>(null)
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false)
  const [data, setData] = useState<AppData>(loadAppData)
  const dataRef = useRef(data)
  const [authReady, setAuthReady] = useState(!supabase)

  const clearAuthError = useCallback(() => {
    setAuthError('')
    setAuthNotice(null)
  }, [])

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return
      const next: AppData = {
        profile: dataRef.current.profile,
        exchanges: loadExchanges(),
      }
      dataRef.current = next
      setData(next)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  useEffect(() => {
    if (!supabase) return
    const client = supabase

    let active = true
    let sessionResolved = false

    const syncUser = (user: User | null) => {
      if (!active) return
      if (user) {
        const isGoogleUser = user.app_metadata?.provider === 'google'
        const metadata = user.user_metadata ?? {}
        const customName = isGoogleUser ? getGoogleDisplayName(user.id) : null
        const googleAccountName = isGoogleUser
          ? [metadata.app_display_name, customName, metadata.full_name, metadata.name, metadata.display_name, user.email?.split('@')[0]]
            .find((value): value is string => typeof value === 'string' && Boolean(value.trim()))
            ?.trim()
          : undefined

        if (isGoogleUser && googleAccountName
          && (!metadata.app_display_name || metadata.secret_santa_registered !== true)) {
          void client.auth.updateUser({
            data: {
              app_display_name: googleAccountName,
              full_name: googleAccountName,
              secret_santa_registered: true,
            },
          }).catch(() => {
            // The Google profile still supplies a name if metadata sync is unavailable.
          })
        }

        const resolvedProfile = profileFromUser(user, customName)
        let currentExchanges = loadExchanges()
        if (resolvedProfile) {
          const synced = syncUserNameInExchanges(currentExchanges, user.id, resolvedProfile.name)
          if (synced !== currentExchanges) {
            currentExchanges = synced
            saveAppData({ profile: null, exchanges: synced })
          }
        }
        const next: AppData = {
          exchanges: currentExchanges,
          profile: resolvedProfile,
        }
        dataRef.current = next
        setData(next)
        setAuthError('')
        setAuthNotice(null)
      } else {
        const next: AppData = {
          exchanges: loadExchanges(),
          profile: null,
        }
        dataRef.current = next
        setData(next)
      }
      sessionResolved = true
      setAuthReady(true)
    }

    const { data: { subscription } } = client.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setIsPasswordRecovery(true)
      syncUser(session?.user ?? null)
    })

    void client.auth.initialize()
      .then(async ({ error: initError }) => {
        if (!active) return
        if (initError) {
          console.error('Could not complete OAuth callback initialization.', initError)
          clearPendingGoogleAuth()
          setPostLoginRedirect(null)
          setAuthError((current) => current || formatOAuthError(initError.code ?? '', initError.message))
        }
        const { data: sessionData, error } = await client.auth.getSession()
        if (!active) return
        if (error) {
          console.error('Could not restore the Supabase session.', error)
          setAuthError((current) => current || formatOAuthError(error.code ?? '', error.message))
        }
        if (!sessionResolved) {
          syncUser(sessionData.session?.user ?? null)
        }
      })
      .catch((error: unknown) => {
        if (!active) return
        console.error('Could not restore the Supabase session.', error)
        clearPendingGoogleAuth()
        setPostLoginRedirect(null)
        setAuthError((current) => current || 'Google sign-in could not be completed. Please try again.')
        if (!sessionResolved) syncUser(null)
      })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  const commit = useCallback((next: AppData) => {
    saveAppData(next)
    dataRef.current = next
    setData(next)
  }, [])

  const signInWithGoogle = useCallback(async (redirectPath?: string) => {
    setAuthSessionPersistence(true)
    const issues = getAuthConfigurationIssues()
    if (issues.length > 0) {
      console.warn('Google OAuth environment configuration is incomplete:', issues)
    }
    const client = requireSupabase()
    clearPendingGoogleAuth()
    setPostLoginRedirect(redirectPath ?? null)
    try {
      const { data: oauthData, error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/dashboard`,
          queryParams: { prompt: 'select_account' },
        },
      })
      if (error) throw error
      if (!oauthData?.url) {
        throw new Error('Could not start Google authentication.')
      }
    } catch (error) {
      clearPendingGoogleAuth()
      setPostLoginRedirect(null)
      throw error
    }
  }, [])

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    const client = requireSupabase()
    setAuthSessionPersistence(true)
    const { error } = await client.auth.signInWithPassword({ email: email.trim(), password })
    if (error) throw error
    setIsPasswordRecovery(false)
  }, [])

  const signUpWithEmail = useCallback(async (name: string, email: string, password: string) => {
    const client = requireSupabase()
    setAuthSessionPersistence(true)
    const { data: signupData, error } = await client.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          app_display_name: name.trim(),
          full_name: name.trim(),
          secret_santa_registered: true,
        },
        emailRedirectTo: `${window.location.origin}/login`,
      },
    })
    if (error) throw error
    if (!signupData.user?.identities?.length) {
      const duplicateError = new Error('An account with this email already exists.')
      Object.assign(duplicateError, { code: 'email_exists' })
      throw duplicateError
    }
    return !signupData.session
  }, [])

  const sendPasswordReset = useCallback(async (email: string) => {
    const client = requireSupabase()
    const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    })
    if (error) throw error
  }, [])

  const updatePassword = useCallback(async (password: string) => {
    const client = requireSupabase()
    const { error } = await client.auth.updateUser({ password })
    if (error) throw error
    const { error: signOutError } = await client.auth.signOut()
    if (signOutError) throw signOutError
    setIsPasswordRecovery(false)
  }, [])

  const updateDisplayName = useCallback(async (name: string) => {
    const trimmedName = name.trim()
    if (trimmedName.length < 2 || trimmedName.length > 60) {
      throw new Error('Your name must be between 2 and 60 characters.')
    }
    const client = requireSupabase()
    const currentProfile = dataRef.current.profile
    if (!currentProfile) throw new Error('Sign in to update your profile.')
    const { data: updatedData, error } = await client.auth.updateUser({
      data: {
        app_display_name: trimmedName,
        full_name: trimmedName,
      },
    })
    if (error) throw error
    const updatedProfile = profileFromUser(updatedData.user, trimmedName)
    if (!updatedProfile) throw new Error('Your profile could not be refreshed. Please sign in again.')
    if (updatedProfile.provider === 'google') setGoogleDisplayName(updatedProfile.id, trimmedName)
    const renamedExchanges = syncUserNameInExchanges(loadExchanges(), updatedProfile.id, trimmedName)
    commit({ profile: updatedProfile, exchanges: renamedExchanges })
  }, [commit])

  const signOut = useCallback(async () => {
    clearPendingGoogleAuth()
    setPostLoginRedirect(null)

    if (supabase) {
      const { error } = await supabase.auth.signOut()
      if (error) throw error
    }
    const next: AppData = {
      profile: null,
      exchanges: loadExchanges(),
    }
    dataRef.current = next
    setData(next)
    setAuthError('')
    setAuthNotice(null)
    setIsPasswordRecovery(false)
  }, [])

  const createExchange = useCallback((exchange: Exchange) => {
    const currentExchanges = loadExchanges()
    const profile = dataRef.current.profile
    if (!profile || exchange.organizerId !== profile.id || !exchange.participants.some(({ id }) => id === profile.id)) {
      throw new Error('Only the signed-in organizer can create this exchange.')
    }
    if (currentExchanges.some((item) => item.code === exchange.code)) {
      throw new Error('This invitation code is already in use. Try creating the exchange again.')
    }
    commit({ profile, exchanges: [exchange, ...currentExchanges] })
  }, [commit])

  const generateInvitationCode = useCallback(() => (
    generateCode(loadExchanges().map((exchange) => exchange.code))
  ), [])

  const findExchangeByCode = useCallback((code: string) => {
    if (!dataRef.current.profile) return undefined
    const normalized = code.trim().toUpperCase()
    if (!normalized) return undefined
    return loadExchanges().find((exchange) => exchange.code === normalized)
  }, [])

  const joinExchange = useCallback((id: string, invitationCode: string, participant: Participant) => {
    const currentExchanges = loadExchanges()
    const profile = dataRef.current.profile
    const exchange = currentExchanges.find((item) => item.id === id)
    if (!profile || participant.id !== profile.id || !exchange
      || exchange.code !== invitationCode.trim().toUpperCase()) {
      throw new Error('This invitation could not be verified.')
    }
    if (exchange.participants.some(({ id: participantId }) => participantId === profile.id)) {
      throw new Error('You have already joined this exchange.')
    }
    if (!exchange.registrationOpen || exchange.assignments) {
      throw new Error('Registration for this exchange is closed.')
    }
    if (exchange.participants.length >= exchange.participantLimit) {
      throw new Error('This exchange has reached its participant limit.')
    }
    commit({
      profile,
      exchanges: currentExchanges.map((item) => item.id === id
        ? { ...item, participants: [...item.participants, participant] }
        : item),
    })
  }, [commit])

  const updateExchange = useCallback((id: string, update: (exchange: Exchange) => Exchange) => {
    const currentExchanges = loadExchanges()
    const profile = dataRef.current.profile
    const existing = currentExchanges.find((exchange) => exchange.id === id)
    if (!profile || !existing || (
      existing.organizerId !== profile.id
      && !existing.participants.some(({ id: participantId }) => participantId === profile.id)
    )) throw new Error('This exchange is not available to your account.')

    let next = update(existing)
    if (next.id !== existing.id || next.organizerId !== existing.organizerId || next.code !== existing.code) {
      throw new Error('The exchange owner and invitation code cannot be changed.')
    }
    const organizer = existing.organizerId === profile.id

    if (!existing.assignments && next.participants.length < existing.participants.length) {
      const nextParticipantIds = new Set(next.participants.map(({ id: personId }) => personId))
      const removedIds = new Set(
        existing.participants.map(({ id: personId }) => personId).filter((personId) => !nextParticipantIds.has(personId)),
      )
      next = {
        ...next,
        participants: scrubRemovedParticipantExclusions(next.participants, removedIds),
      }
    }

    if (!organizer && !isParticipantUpdateAllowed(existing, next, profile.id)) {
      throw new Error('You can only update your own participant details.')
    }
    if (existing.assignments && !sameValue(existing.assignments, next.assignments)) {
      throw new Error('A completed draw cannot be changed or repeated.')
    }
    if (existing.assignments && !sameValue(existing.participants, next.participants)
      && !isParticipantUpdateAllowed(existing, next, profile.id)) {
      throw new Error('Participant roster, exclusions, and exchange settings cannot be changed after the draw.')
    }
    if (existing.assignments && !sameValue({ ...existing, participants: [] }, { ...next, participants: [] })) {
      throw new Error('Exchange settings cannot be changed after the draw.')
    }
    if (next.assignments && !existing.assignments) {
      if (!organizer || existing.registrationOpen || next.registrationOpen || !isValidDraw(next.assignments, next)) {
        throw new Error('The draw is not eligible to be completed.')
      }
    }
    commit({
      profile,
      exchanges: currentExchanges.map((exchange) => exchange.id === id ? next : exchange),
    })
  }, [commit])

  const deleteExchange = useCallback((id: string) => {
    const currentExchanges = loadExchanges()
    const profile = dataRef.current.profile
    const existing = currentExchanges.find((exchange) => exchange.id === id)
    if (!profile || !existing || existing.organizerId !== profile.id) {
      throw new Error('Only the exchange creator can delete this exchange.')
    }
    commit({
      profile,
      exchanges: currentExchanges.filter((exchange) => exchange.id !== id),
    })
  }, [commit])

  const visibleData = useMemo(() => ({
    ...data,
    exchanges: data.profile
      ? data.exchanges.filter((exchange) => exchange.organizerId === data.profile?.id
        || exchange.participants.some(({ id }) => id === data.profile?.id))
      : [],
  }), [data])

  return (
    <AppDataContext.Provider value={{
      ...visibleData,
      authReady,
      isPasswordRecovery,
      authError,
      authNotice,
      clearAuthError,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      updatePassword,
      updateDisplayName,
      signOut,
      createExchange,
      generateInvitationCode,
      findExchangeByCode,
      joinExchange,
      updateExchange,
      deleteExchange,
    }}>
      {children}
    </AppDataContext.Provider>
  )
}
