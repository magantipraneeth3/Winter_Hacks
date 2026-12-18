import { AnimatePresence } from 'framer-motion'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import AppFooter from '../components/AppFooter'
import AuroraBackground from '../components/AuroraBackground'
import LoginPage from '../pages/LoginPage'

export default function AuthLayout() {
  const location = useLocation()
  const pageLabel = location.pathname === '/signup'
    ? 'Sign up'
    : location.pathname === '/forgot-password'
      ? 'Forgot password'
      : location.pathname === '/reset-password'
        ? 'Reset password'
        : 'Sign in'

  return (
    <div className="auth-shell">
      <AuroraBackground />
      <div className="auth-workspace">
        <header className="auth-topbar">
          <div className="auth-breadcrumb"><span>Workspace</span><i>/</i><strong>{pageLabel}</strong></div>
          <span className="auth-topbar-note"><span className="secure-dot" aria-hidden="true" />Thoughtful gifting, made simple</span>
        </header>

        <main className="auth-main">
          <AnimatePresence mode="wait">
            <Routes location={location} key={location.pathname}>
              <Route path="/login" element={<LoginPage mode="signin" />} />
              <Route path="/signup" element={<LoginPage mode="signup" />} />
              <Route path="/forgot-password" element={<LoginPage mode="forgot" />} />
              <Route path="/reset-password" element={<LoginPage mode="reset" />} />
              <Route path="*" element={<Navigate to="/login" state={{ from: location }} replace />} />
            </Routes>
          </AnimatePresence>
        </main>
        <AppFooter />
      </div>
    </div>
  )
}
