import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { AppData, Exchange, Participant, Profile } from './exchangeStore'
import { AppDataContext, type AuthNoticeState } from './appData'
import {
  confirmEmailSignUp,
  finishPasswordReset,
  getAuthConfigurationIssues,
  getCognitoProfile,
  resendEmailSignUpCode,
  setAuthSessionPersistence,
  signInWithEmail as cognitoSignIn,
  signInWithGoogle as cognitoGoogleSignIn,
  signOutOfCognito,
  signUpWithEmail as cognitoSignUp,
  startPasswordReset,
  updateCognitoDisplayName,
} from './cognito'
import {
  createExchange as createRemoteExchange,
  getAssignment as getRemoteAssignment,
  getExchange as getRemoteExchange,
  joinExchange as joinRemoteExchange,
  leaveExchange as leaveRemoteExchange,
  listExchanges,
  lookupExchange,
  patchExchange,
  removeExchange as deleteRemoteExchange,
  removeParticipant as removeRemoteParticipant,
  revealAssignment as revealRemoteAssignment,
  runDraw as runRemoteDraw,
  saveMyDetails,
  saveWishlist,
  updateProfile as updateRemoteProfile,
} from './exchangeApi'
import { setPostLoginRedirect } from './exchangeStore'

type UpdatableEvent = Pick<Exchange,
  'name' | 'budgetMin' | 'budgetMax' | 'currency' | 'date' | 'deadline' | 'description' | 'city' | 'participantLimit' | 'registrationOpen'
>
type ParticipantUpdate = Pick<Participant, 'city' | 'country' | 'preferences' | 'note' | 'exclusions'>
const emptyData: AppData = { profile: null, exchanges: [] }

function sameValue(left: unknown, right: unknown) {
  return JSON.stringify(left) === JSON.stringify(right)
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(emptyData)
  const dataRef = useRef(data)
  const [authReady, setAuthReady] = useState(false)
  const [authError, setAuthError] = useState('')
  const [authNotice, setAuthNotice] = useState<AuthNoticeState | null>(null)

  const commit = useCallback((next: AppData) => {
    dataRef.current = next
    setData(next)
  }, [])

  const refreshExchanges = useCallback(async (profile = dataRef.current.profile) => {
    if (!profile) return []
    const exchanges = await listExchanges()
    commit({ profile, exchanges })
    return exchanges
  }, [commit])

  const replaceExchange = useCallback((exchange: Exchange) => {
    const current = dataRef.current
    const found = current.exchanges.some((item) => item.id === exchange.id)
    commit({
      ...current,
      exchanges: found
        ? current.exchanges.map((item) => item.id === exchange.id ? exchange : item)
        : [exchange, ...current.exchanges],
    })
  }, [commit])

  const refreshSignedInState = useCallback(async () => {
    const profile = await getCognitoProfile()
    if (!profile) {
      commit(emptyData)
      return
    }
    commit({ profile, exchanges: [] })
    try {
      await refreshExchanges(profile)
      setAuthError('')
    } catch (error) {
      setAuthError(errorMessage(error, 'Your account is signed in, but the exchange service could not be reached.'))
    }
  }, [commit, refreshExchanges])

  useEffect(() => {
    let active = true
    const restore = async () => {
      try {
        const profile = await getCognitoProfile()
        if (!active) return
        if (!profile) {
          commit(emptyData)
        } else {
          commit({ profile, exchanges: [] })
          try {
            const exchanges = await listExchanges()
            if (active) commit({ profile, exchanges })
          } catch (error) {
            if (active) setAuthError(errorMessage(error, 'The exchange service could not be reached.'))
          }
        }
      } catch {
        if (active && getAuthConfigurationIssues().length) {
          setAuthError('Add the Cognito user pool settings and backend API URL to frontend/.env.')
        }
      } finally {
        if (active) setAuthReady(true)
      }
    }
    void restore()
    return () => { active = false }
  }, [commit])

  const clearAuthError = useCallback(() => {
    setAuthError('')
    setAuthNotice(null)
  }, [])

  const signInWithGoogle = useCallback(async (redirectPath?: string) => {
    setAuthSessionPersistence(true)
    setPostLoginRedirect(redirectPath ?? null)
    try {
      await cognitoGoogleSignIn()
    } catch (error) {
      setPostLoginRedirect(null)
      throw error
    }
  }, [])

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setAuthSessionPersistence(true)
    await cognitoSignIn(email, password)
    setAuthNotice(null)
    await refreshSignedInState()
  }, [refreshSignedInState])

  const signUpWithEmail = useCallback(async (name: string, email: string, password: string) => {
    setAuthSessionPersistence(true)
    return cognitoSignUp(name, email, password)
  }, [])

  const confirmSignUp = useCallback(async (email: string, code: string, password: string) => {
    await confirmEmailSignUp(email, code)
    await cognitoSignIn(email, password)
    await refreshSignedInState()
  }, [refreshSignedInState])

  const resendSignUpCode = useCallback(async (email: string) => {
    await resendEmailSignUpCode(email)
  }, [])

  const sendPasswordReset = useCallback(async (email: string) => {
    await startPasswordReset(email)
  }, [])

  const updatePassword = useCallback(async (email: string, code: string, password: string) => {
    await finishPasswordReset(email, code, password)
    try { await signOutOfCognito() } catch { /* The password change has already succeeded. */ }
    commit(emptyData)
  }, [commit])

  const updateDisplayName = useCallback(async (name: string) => {
    const trimmed = name.trim()
    if (trimmed.length < 2 || trimmed.length > 60) {
      throw new Error('Your name must be between 2 and 60 characters.')
    }
    const profile = dataRef.current.profile
    if (!profile) throw new Error('Sign in to update your profile.')
    await updateCognitoDisplayName(trimmed)
    await updateRemoteProfile(trimmed)
    const updatedProfile: Profile = { ...profile, name: trimmed }
    const exchanges = (await listExchanges()).map((exchange) => ({
      ...exchange,
      organizerName: exchange.organizerId === profile.id ? trimmed : exchange.organizerName,
      participants: exchange.participants.map((person) => person.id === profile.id ? { ...person, name: trimmed } : person),
    }))
    commit({ profile: updatedProfile, exchanges })
  }, [commit])

  const signOut = useCallback(async () => {
    setPostLoginRedirect(null)
    await signOutOfCognito()
    commit(emptyData)
    setAuthError('')
    setAuthNotice(null)
  }, [commit])

  const createExchange = useCallback(async (exchange: Exchange) => {
    const profile = dataRef.current.profile
    if (!profile) throw new Error('Sign in before creating an exchange.')
    const created = await createRemoteExchange({
      name: exchange.name,
      budgetMin: exchange.budgetMin,
      budgetMax: exchange.budgetMax,
      currency: exchange.currency,
      date: exchange.date,
      deadline: exchange.deadline,
      description: exchange.description,
      city: exchange.city,
      participantLimit: exchange.participantLimit,
      organizerCity: exchange.participants.find((person) => person.id === profile.id)?.city ?? '',
    })
    replaceExchange(created)
    return created
  }, [replaceExchange])

  const findExchangeByCode = useCallback(async (code: string) => lookupExchange(code), [])

  const joinExchange = useCallback(async (code: string, city: string, country: string) => {
    const exchange = await joinRemoteExchange(code, city, country)
    replaceExchange(exchange)
    return exchange
  }, [replaceExchange])

  const updateExchange = useCallback(async (id: string, update: (exchange: Exchange) => Exchange) => {
    const current = dataRef.current.exchanges.find((exchange) => exchange.id === id)
    const profile = dataRef.current.profile
    if (!current || !profile) throw new Error('This exchange is not available to your account.')
    const next = update(current)
    if (next.id !== current.id || next.organizerId !== current.organizerId || next.code !== current.code) {
      throw new Error('The exchange owner and invitation code cannot be changed.')
    }
    let refreshed = current

    if (!current.assignments && next.assignments) {
      await runRemoteDraw(id)
      refreshed = await getRemoteExchange(id)
      replaceExchange(refreshed)
      return
    }

    const eventFields: (keyof UpdatableEvent)[] = [
      'name', 'budgetMin', 'budgetMax', 'currency', 'date', 'deadline', 'description', 'city', 'participantLimit', 'registrationOpen',
    ]
    const eventPatch: Partial<UpdatableEvent> = {}
    for (const field of eventFields) {
      if (!sameValue(current[field], next[field])) Object.assign(eventPatch, { [field]: next[field] })
    }
    if (Object.keys(eventPatch).length) refreshed = await patchExchange(id, eventPatch)

    const nextIds = new Set(next.participants.map((person) => person.id))
    const removed = current.participants.filter((person) => !nextIds.has(person.id))
    for (const person of removed) {
      await removeRemoteParticipant(id, person.id)
      refreshed = await getRemoteExchange(id)
    }

    const currentPerson = current.participants.find((person) => person.id === profile.id)
    const nextPerson = next.participants.find((person) => person.id === profile.id)
    if (currentPerson && nextPerson) {
      if (!sameValue(currentPerson.wishlist, nextPerson.wishlist)) {
        refreshed = await saveWishlist(id, nextPerson.wishlist)
      }
      const fields: (keyof ParticipantUpdate)[] = ['city', 'country', 'preferences', 'note', 'exclusions']
      const detailPatch: Partial<ParticipantUpdate> = {}
      for (const field of fields) {
        if (!sameValue(currentPerson[field], nextPerson[field])) Object.assign(detailPatch, { [field]: nextPerson[field] })
      }
      if (Object.keys(detailPatch).length) {
        const candidate = { ...currentPerson, ...detailPatch } as ParticipantUpdate
        refreshed = await saveMyDetails(id, candidate)
      }
      if (currentPerson.revealedAt !== nextPerson.revealedAt) {
        throw new Error('Use the private reveal action to open your recipient.')
      }
    }
    if (refreshed === current) refreshed = await getRemoteExchange(id)
    replaceExchange(refreshed)
  }, [replaceExchange])

  const deleteExchange = useCallback(async (id: string) => {
    await deleteRemoteExchange(id)
    const current = dataRef.current
    commit({ ...current, exchanges: current.exchanges.filter((exchange) => exchange.id !== id) })
  }, [commit])

  const removeParticipant = useCallback(async (id: string, participantId: string) => {
    const exchange = await removeRemoteParticipant(id, participantId)
    replaceExchange(exchange)
  }, [replaceExchange])

  const leaveExchange = useCallback(async (id: string) => {
    await leaveRemoteExchange(id)
    const current = dataRef.current
    commit({ ...current, exchanges: current.exchanges.filter((exchange) => exchange.id !== id) })
  }, [commit])

  const startDraw = useCallback(async (id: string) => {
    replaceExchange(await runRemoteDraw(id))
  }, [replaceExchange])

  const getAssignment = useCallback(async (id: string) => getRemoteAssignment(id), [])

  const revealAssignment = useCallback(async (id: string) => {
    const result = await revealRemoteAssignment(id)
    replaceExchange(await getRemoteExchange(id))
    return result
  }, [replaceExchange])

  const visibleData = data

  return (
    <AppDataContext.Provider value={{
      ...visibleData,
      authReady,
      authError,
      authNotice,
      clearAuthError,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      confirmSignUp,
      resendSignUpCode,
      sendPasswordReset,
      updatePassword,
      updateDisplayName,
      signOut,
      createExchange,
      findExchangeByCode,
      joinExchange,
      updateExchange,
      deleteExchange,
      removeParticipant,
      leaveExchange,
      startDraw,
      getAssignment,
      revealAssignment,
    }}>
      {children}
    </AppDataContext.Provider>
  )
}
