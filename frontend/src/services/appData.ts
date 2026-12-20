import { createContext, useContext } from 'react'
import type { AssignmentResult, InvitationPreview } from './exchangeApi'
import type { AppData, Exchange } from './exchangeStore'

export type AuthNoticeState = {
  message: string
  suggestSignUp?: boolean
  suggestedName?: string
}

export type AppDataContextValue = AppData & {
  authReady: boolean
  authError: string
  authNotice: AuthNoticeState | null
  clearAuthError: () => void
  signInWithGoogle: (credential: string, redirectPath?: string) => Promise<void>
  signInWithEmail: (email: string, password: string) => Promise<void>
  signUpWithEmail: (name: string, email: string, password: string) => Promise<boolean>
  confirmSignUp: (email: string, code: string, password: string) => Promise<void>
  resendSignUpCode: (email: string) => Promise<void>
  sendPasswordReset: (email: string) => Promise<void>
  updatePassword: (email: string, code: string, password: string) => Promise<void>
  updateDisplayName: (name: string) => Promise<void>
  signOut: () => Promise<void>
  createExchange: (exchange: Exchange) => Promise<Exchange>
  findExchangeByCode: (code: string) => Promise<InvitationPreview>
  joinExchange: (code: string, city: string, country: string) => Promise<Exchange>
  updateExchange: (id: string, update: (exchange: Exchange) => Exchange) => Promise<void>
  deleteExchange: (id: string) => Promise<void>
  removeParticipant: (id: string, participantId: string) => Promise<void>
  leaveExchange: (id: string) => Promise<void>
  startDraw: (id: string) => Promise<void>
  getAssignment: (id: string) => Promise<AssignmentResult>
  revealAssignment: (id: string) => Promise<AssignmentResult>
}

export const AppDataContext = createContext<AppDataContextValue | null>(null)

export function useAppData() {
  const context = useContext(AppDataContext)
  if (!context) throw new Error('useAppData must be used inside AppDataProvider.')
  return context
}
