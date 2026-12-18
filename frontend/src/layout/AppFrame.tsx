import { LoaderCircle } from 'lucide-react'
import { useAppData } from '../services/appData'
import { useLocation } from 'react-router-dom'
import AppFooter from '../components/AppFooter'
import AuroraBackground from '../components/AuroraBackground'
import AuthLayout from './AuthLayout'
import DashboardLayout from './DashboardLayout'

type AppFrameProps = { preview?: boolean }

export default function AppFrame({ preview = false }: AppFrameProps) {
  const { authReady, profile } = useAppData()
  const location = useLocation()

  if (!authReady) {
    return (
      <div className="auth-shell">
        <AuroraBackground />
        <main className="auth-main">
          <div className="auth-loading" role="status">
            <LoaderCircle size={18} className="auth-spinner" aria-hidden="true" />
            <span>Restoring your session…</span>
          </div>
        </main>
        <AppFooter />
      </div>
    )
  }

  if (!profile) {
    return <AuthLayout />
  }

  if (location.pathname === '/reset-password') {
    return <AuthLayout />
  }

  return <DashboardLayout preview={preview} />
}
