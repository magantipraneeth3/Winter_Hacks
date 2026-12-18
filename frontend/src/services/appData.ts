import { createContext, useContext } from 'react'
import type { AppData, Exchange } from './exchangeStore'

export type AuthNoticeState = {
  message: string
  suggestSignUp?: boolean
  suggestedName?: string
}

export type AppDataContextValue = AppData & {
  authReady: boolean
  isPasswordRecovery: boolean
  authError: string
  authNotice: AuthNoticeState | null
  clearAuthError: () => void
  signInWithGoogle: (redirectPath?: string) => Promise<void>
  signInWithEmail: (email: string, password: string) => Promise<void>
  signUpWithEmail: (name: string, email: string, password: string) => Promise<boolean>
  sendPasswordReset: (email: string) => Promise<void>
  updatePassword: (password: string) => Promise<void>
  updateDisplayName: (name: string) => Promise<void>
  signOut: () => Promise<void>
  createExchange: (exchange: Exchange) => void
  generateInvitationCode: () => string
  findExchangeByCode: (code: string) => Exchange | undefined
  joinExchange: (id: string, invitationCode: string, participant: Exchange['participants'][number]) => void
  updateExchange: (id: string, update: (exchange: Exchange) => Exchange) => void
  deleteExchange: (id: string) => void
}

export const AppDataContext = createContext<AppDataContextValue | null>(null)

export function useAppData() {
  const context = useContext(AppDataContext)
  if (!context) throw new Error('useAppData must be used inside AppDataProvider.')
  return context
}
