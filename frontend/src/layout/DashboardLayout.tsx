import { useEffect, useState } from 'react'
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence } from 'framer-motion'
import {
  CalendarDays,
  Eye,
  Gift,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Sparkles,
  Users,
  UserRound,
  X,
} from 'lucide-react'
import { useAppData } from '../services/appData'
import { consumePostLoginRedirect } from '../services/exchangeStore'
import AppFooter from '../components/AppFooter'
import AuroraBackground from '../components/AuroraBackground'
import CreateEvent from '../pages/CreateEvent'
import Dashboard from '../pages/Dashboard'
import ExchangeDetail from '../pages/ExchangeDetail'
import JoinEvent from '../pages/JoinEvent'
import MyEvents from '../pages/MyEvents'
import ProfileSettings from '../pages/ProfileSettings'

type DashboardLayoutProps = {
  preview?: boolean
}

function Brand() {
  return (
    <span className="brand">
      <span className="brand-mark" aria-hidden="true"><Gift size={18} strokeWidth={1.8} /></span>
      <span className="brand-name">Secret Santa</span>
    </span>
  )
}

function SidebarAvatar({ picture, name }: { picture?: string; name: string }) {
  const [failedUrl, setFailedUrl] = useState('')
  const showPicture = Boolean(picture && failedUrl !== picture)
  if (showPicture && picture) {
    return (
      <img
        src={picture}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(picture)}
      />
    )
  }
  return <>{name.slice(0, 1).toUpperCase()}</>
}

export default function DashboardLayout({ preview = false }: DashboardLayoutProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const location = useLocation()
  const navigate = useNavigate()
  const { profile, signOut, authError } = useAppData()
  const closeMenu = () => setMenuOpen(false)
  const dashboardPath = preview ? '/preview/dashboard' : '/dashboard'

  useEffect(() => {
    if (!profile || preview) return
    const pendingRedirect = consumePostLoginRedirect()
    if (pendingRedirect && pendingRedirect !== location.pathname + location.search) {
      navigate(pendingRedirect, { replace: true })
    }
  }, [location.pathname, location.search, navigate, preview, profile])

  if (!profile) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  const leaveAccount = async () => {
    closeMenu()
    setSignOutError('')
    try {
      await signOut()
      navigate('/login', { replace: true })
    } catch {
      setSignOutError('Could not sign out. Please try again.')
    }
  }

  const pageLabel = location.pathname === '/events/new'
    ? 'New event'
    : location.pathname === '/events'
      ? 'My events'
      : location.pathname.startsWith('/events/')
        ? 'Exchange details'
        : location.pathname === '/join'
          ? 'Join an event'
          : location.pathname === '/profile'
            ? 'Profile'
            : 'Overview'

  return (
    <div className={`app-frame${preview ? ' app-frame--preview' : ''}`}>
      <AuroraBackground />
      <aside className={`sidebar${menuOpen ? ' sidebar--open' : ''}`}>
        <div className="sidebar-top">
          <NavLink to={dashboardPath} className="brand-link" onClick={closeMenu} aria-label="Secret Santa home">
            <Brand />
          </NavLink>
          <button className="icon-button mobile-close" type="button" onClick={closeMenu} aria-label="Close navigation">
            <X size={19} />
          </button>
        </div>
        <div className="workspace-label">YOUR SPACE</div>
        <nav id="primary-navigation" className="primary-nav" aria-label="Main navigation">
          <NavLink to={dashboardPath} end onClick={closeMenu} className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}>
            <LayoutDashboard size={18} /> <span>Overview</span>
          </NavLink>
          {preview ? (
            <>
              <span className="nav-link nav-link--disabled" aria-disabled="true" title="Unavailable in this preview"><CalendarDays size={18} /> <span>My events</span></span>
              <span className="nav-link nav-link--disabled" aria-disabled="true" title="Unavailable in this preview"><Plus size={18} /> <span>Create an event</span></span>
              <span className="nav-link nav-link--disabled" aria-disabled="true" title="Unavailable in this preview"><Users size={18} /> <span>Join an event</span></span>
              <span className="nav-link nav-link--disabled" aria-disabled="true" title="Unavailable in this preview"><UserRound size={18} /> <span>Profile</span></span>
            </>
          ) : (
            <>
              <NavLink to="/events" end onClick={closeMenu} className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}>
                <CalendarDays size={18} /> <span>My events</span>
              </NavLink>
              <NavLink to="/events/new" onClick={closeMenu} className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}>
                <Plus size={18} /> <span>Create an event</span>
              </NavLink>
              <NavLink to="/join" onClick={closeMenu} className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}>
                <Users size={18} /> <span>Join an event</span>
              </NavLink>
              <NavLink to="/profile" onClick={closeMenu} className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}>
                <UserRound size={18} /> <span>Profile</span>
              </NavLink>
            </>
          )}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <span className="note-icon"><Sparkles size={16} /></span>
            <p>Good gifts begin<br />with good company.</p>
          </div>
          <div className="sidebar-account">
            <span className="sidebar-avatar">
              <SidebarAvatar picture={profile.picture} name={profile.name} />
            </span>
            <span className="sidebar-account-copy">
              <strong>{preview ? 'Preview only' : profile.name}</strong>
              <span className="sidebar-account-status">
                {preview ? 'Read-only preview' : 'Authenticated Account'}
              </span>
              {!preview && profile.email && (
                <small className="sidebar-account-email" title={profile.email}>{profile.email}</small>
              )}
            </span>
            {!preview && (
              <button className="sidebar-signout" type="button" onClick={leaveAccount} aria-label="Sign out" title="Logout">
                <LogOut size={15} />
              </button>
            )}
          </div>
        </div>
      </aside>

      {menuOpen && <button className="mobile-backdrop" onClick={closeMenu} aria-label="Close menu" />}

      <main className="main-column">
        <header className="topbar">
          <button className="icon-button mobile-menu" type="button" onClick={() => setMenuOpen(true)} aria-label="Open navigation" aria-expanded={menuOpen} aria-controls="primary-navigation">
            <Menu size={20} />
          </button>
          <div className="breadcrumb">
            <span>{preview ? 'Preview' : 'Workspace'}</span>
            <span className="breadcrumb-separator">/</span>
            <strong>{pageLabel}</strong>
          </div>
          <div className="topbar-actions">
            <div className="topbar-note"><span className="secure-dot" aria-hidden="true" /> Thoughtful gifting, made simple</div>
          </div>
        </header>
        {signOutError && <p className="form-error app-action-error" role="alert">{signOutError}</p>}
        {authError && <p className="form-error app-action-error" role="alert">{authError}</p>}
        {preview && <div className="preview-notice" role="note"><span><Eye size={15} aria-hidden="true" /> UI preview — read-only view.</span></div>}
        <AnimatePresence mode="wait">
          {preview ? (
            <Routes location={location} key={location.pathname}>
              <Route path="dashboard" element={<Dashboard preview />} />
              <Route path="*" element={<Navigate to="/preview/dashboard" replace />} />
            </Routes>
          ) : (
            <Routes location={location} key={location.pathname}>
              <Route path="/dashboard" element={<Dashboard onCreate={() => navigate('/events/new')} onJoin={() => navigate('/join')} />} />
              <Route path="/events" element={<MyEvents />} />
              <Route path="/events/new" element={<CreateEvent />} />
              <Route path="/events/:eventId" element={<ExchangeDetail />} />
              <Route path="/join" element={<JoinEvent />} />
              <Route path="/profile" element={<ProfileSettings />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          )}
        </AnimatePresence>
        <AppFooter />
      </main>
    </div>
  )
}
