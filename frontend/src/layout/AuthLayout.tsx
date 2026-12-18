import {
  CalendarDays,
  Eye,
  Gift,
  LayoutDashboard,
  Plus,
  Sparkles,
  Users,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { AnimatePresence } from 'framer-motion'
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import AppFooter from '../components/AppFooter'
import AuroraBackground from '../components/AuroraBackground'
import LoginPage from '../pages/LoginPage'

function GuestNavLink({ to, children, active = false }: { to: string; children: ReactNode; active?: boolean }) {
  return <NavLink to={to} className={`nav-link${active ? ' is-active' : ''}`}>{children}</NavLink>
}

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
      <aside className="auth-sidebar">
        <Link to="/login" className="auth-sidebar-brand">
          <span className="auth-sidebar-mark" aria-hidden="true"><Gift size={21} strokeWidth={1.8} /></span>
          <span>Secret Santa</span>
        </Link>
        <p className="auth-sidebar-heading">YOUR SPACE</p>
        <nav className="auth-sidebar-nav" aria-label="Workspace navigation">
          <GuestNavLink to="/dashboard" active={location.pathname === '/login'}><LayoutDashboard size={18} /><span>Overview</span></GuestNavLink>
          <GuestNavLink to="/events"><CalendarDays size={18} /><span>My events</span></GuestNavLink>
          <GuestNavLink to="/events/new"><Plus size={19} /><span>Create an event</span></GuestNavLink>
          <GuestNavLink to="/join"><Users size={18} /><span>Join an event</span></GuestNavLink>
        </nav>
        <div className="auth-sidebar-bottom">
          <div className="auth-sidebar-note">
            <Sparkles size={17} aria-hidden="true" />
            <p>Good gifts begin<br />with good company.</p>
          </div>
          <div className="auth-guest-access">
            <span className="auth-guest-eye"><Eye size={18} aria-hidden="true" /></span>
            <span><strong>Guest access</strong><small>No account connected</small></span>
          </div>
        </div>
      </aside>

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
