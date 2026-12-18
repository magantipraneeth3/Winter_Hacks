import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Gift,
  LoaderCircle,
  Sparkles,
} from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import PageMotion from '../components/PageMotion'
import { useAppData } from '../services/appData'
import type { AuthIntent } from '../services/exchangeStore'

type AuthPageMode = AuthIntent | 'forgot' | 'reset'

type LocationState = {
  from?: { pathname?: string; search?: string }
  prefillName?: string
  notice?: string
}

function getErrorCode(error: unknown) {
  if (typeof error !== 'object' || error === null || !('code' in error)) return ''
  return typeof error.code === 'string' ? error.code : ''
}

function describeAuthError(error: unknown) {
  const code = getErrorCode(error)
  const message = error instanceof Error ? error.message.toLowerCase() : ''
  if (code === 'auth_not_configured') {
    return 'Email and password authentication is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to frontend/.env.'
  }
  if (code === 'email_exists' || code === 'user_already_exists' || message.includes('already registered')) {
    return 'An account with this email already exists. Sign in instead.'
  }
  if (code === 'invalid_login_credentials' || message.includes('invalid login credentials')) {
    return 'That email and password do not match. Check them and try again.'
  }
  if (code === 'email_not_confirmed') {
    return 'Please confirm your email address before signing in.'
  }
  if (code === 'weak_password' || message.includes('password should')) {
    return 'Choose a stronger password with at least 8 characters, including uppercase, lowercase, a number, and a symbol.'
  }
  if (message.includes('failed to fetch')) {
    return 'Could not reach the authentication service. Check your connection and Supabase configuration.'
  }
  return error instanceof Error && error.message
    ? error.message
    : 'Authentication could not be completed. Please try again.'
}

function describeGoogleError(error: unknown) {
  const code = getErrorCode(error)
  const message = error instanceof Error ? error.message.toLowerCase() : ''
  if (code === 'auth_not_configured') {
    return 'Google sign-in is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to frontend/.env, then enable Google in Supabase Authentication providers.'
  }
  if (code === 'provider_disabled' || code === 'unsupported_provider') {
    return 'Google sign-in is not enabled in the Supabase Authentication providers configuration.'
  }
  if (message.includes('failed to fetch')) {
    return 'Could not reach Google authentication. Check your connection and Supabase configuration.'
  }
  return error instanceof Error && error.message
    ? error.message
    : 'Google sign-in could not be completed. Please try again.'
}

function GoogleMark() {
  return (
    <span className="login-google-badge" aria-hidden="true">
      <svg width="16" height="16" viewBox="0 0 24 24">
        <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.64v3.02h3.88c2.27-2.09 3.54-5.17 3.54-8.9Z" />
        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3.02c-1.08.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.27v3.11A12 12 0 0 0 12 24Z" />
        <path fill="#FBBC05" d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28V6.61H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.39l4.01-3.11Z" />
        <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.61l4.01 3.11C6.23 6.88 8.88 4.77 12 4.77Z" />
      </svg>
    </span>
  )
}

function validEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
}

function strongPassword(value: string) {
  return value.length >= 8
    && /[A-Z]/.test(value)
    && /[a-z]/.test(value)
    && /\d/.test(value)
    && /[^A-Za-z0-9]/.test(value)
}

export default function LoginPage({ mode }: { mode: AuthPageMode }) {
  const navigate = useNavigate()
  const location = useLocation()
  const emailInputRef = useRef<HTMLInputElement>(null)
  const nameInputRef = useRef<HTMLInputElement>(null)
  const {
    authReady,
    authError,
    authNotice,
    clearAuthError,
    isPasswordRecovery,
    profile,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    updatePassword,
  } = useAppData()

  const locationState = location.state as LocationState | null
  const [name, setName] = useState(locationState?.prefillName ?? authNotice?.suggestedName ?? '')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [validationError, setValidationError] = useState('')
  const [requestError, setRequestError] = useState('')
  const [successMessage, setSuccessMessage] = useState(locationState?.notice ?? '')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false)

  const fromState = locationState?.from
  const redirectTarget = fromState?.pathname
    && !fromState.pathname.startsWith('/login')
    && !fromState.pathname.startsWith('/signup')
    && !fromState.pathname.startsWith('/forgot-password')
    && !fromState.pathname.startsWith('/reset-password')
    ? `${fromState.pathname}${fromState.search ?? ''}`
    : '/dashboard'

  useEffect(() => {
    if (profile && mode !== 'reset') navigate(redirectTarget, { replace: true })
  }, [mode, navigate, profile, redirectTarget])

  const clearFeedback = () => {
    setValidationError('')
    setRequestError('')
    setSuccessMessage('')
    clearAuthError()
  }

  const validatePassword = (value: string) => strongPassword(value)
    ? ''
    : 'Use at least 8 characters with uppercase and lowercase letters, a number, and a symbol.'

  const submitForm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    clearFeedback()

    if ((mode === 'signup' || mode === 'reset') && !strongPassword(password)) {
      setValidationError(validatePassword(password))
      return
    }
    if (mode === 'signup' && (name.trim().length < 2 || !/[A-Za-z\p{L}]/u.test(name))) {
      setValidationError('Enter your full name to create an account.')
      nameInputRef.current?.focus()
      return
    }
    if ((mode === 'signin' || mode === 'signup' || mode === 'forgot') && !validEmail(email)) {
      setValidationError('Enter a valid email address.')
      emailInputRef.current?.focus()
      return
    }
    if ((mode === 'signup' || mode === 'reset') && password !== confirmPassword) {
      setValidationError('Your passwords do not match.')
      return
    }

    setIsSubmitting(true)
    try {
      if (mode === 'signin') {
        if (!password) {
          setValidationError('Enter your password to continue.')
          setIsSubmitting(false)
          return
        }
        await signInWithEmail(email, password)
        navigate(redirectTarget, { replace: true })
      } else if (mode === 'signup') {
        const needsConfirmation = await signUpWithEmail(name, email, password)
        if (needsConfirmation) {
          setSuccessMessage('Check your email for a confirmation link. You can sign in after confirming your account.')
        } else {
          navigate(redirectTarget, { replace: true })
        }
      } else if (mode === 'forgot') {
        await sendPasswordReset(email)
        setSuccessMessage('If an account uses this email, a password reset link is on its way. You can request another link below.')
      } else {
        if (!authReady) return
        if (!isPasswordRecovery) {
          setRequestError('This password reset link is invalid or has expired. Request a new reset link to continue.')
          setIsSubmitting(false)
          return
        }
        await updatePassword(password)
        navigate('/login', { replace: true, state: { notice: 'Your password has been updated. Sign in with your new password.' } })
      }
    } catch (error: unknown) {
      setRequestError(mode === 'forgot'
        && getErrorCode(error) !== 'auth_not_configured'
        ? 'We could not send a reset email right now. Please try again in a moment.'
        : describeAuthError(error))
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleGoogleSignIn = async () => {
    clearFeedback()
    setIsGoogleSubmitting(true)
    try {
      await signInWithGoogle(redirectTarget)
    } catch (error: unknown) {
      setRequestError(describeGoogleError(error))
      setIsGoogleSubmitting(false)
    }
  }

  const title = mode === 'signup'
    ? 'Join the exchange.'
    : mode === 'forgot'
      ? 'Find your way back.'
      : mode === 'reset'
        ? 'Choose a new password.'
        : 'Welcome in.'
  const subtitle = mode === 'signup'
    ? 'Create your account and make room for a little holiday magic.'
    : mode === 'forgot'
      ? 'Enter the email linked to your account and we’ll send a reset link.'
      : mode === 'reset'
        ? 'Choose a strong new password for your Secret Santa account.'
        : 'Sign in to open your exchanges and wishlists.'
  const busy = isSubmitting || isGoogleSubmitting || !authReady
  const showGoogle = mode === 'signin' || mode === 'signup'
  const invalidResetLink = mode === 'reset' && authReady && !isPasswordRecovery

  return (
    <PageMotion>
      <section className="login-page" aria-label={mode === 'signup' ? 'Secret Santa sign up' : 'Secret Santa sign in'}>
        <div className="login-hero">
          <p className="login-hero-eyebrow"><span />A MAGICAL CHRISTMAS GIFT EXCHANGE</p>
          <h1 className="login-hero-title">Bring your<br />people<br /><span>a little closer.</span></h1>
          <p className="login-hero-caption">
            A thoughtful exchange starts with the people you love. Sign in to make room for a little more holiday magic.
          </p>
          <p className="login-hero-note"><Sparkles size={16} aria-hidden="true" />Good gifts begin with good company.</p>
        </div>

        <section className="login-card" aria-labelledby="login-title">
          <Link className="login-back-link" to="/dashboard"><ArrowLeft size={15} aria-hidden="true" />Back to overview</Link>
          <div className="login-card-mark" aria-hidden="true"><Gift size={21} /></div>
          <p className="login-card-kicker">YOUR SECRET SANTA SPACE</p>
          <h2 className="login-card-title" id="login-title">{title}</h2>
          <p className="login-welcome">{subtitle}</p>

          {invalidResetLink ? (
            <div className="auth-invalid-reset" role="alert">
              <p>This password reset link is invalid or has expired.</p>
              <Link className="button button-primary login-submit" to="/forgot-password">Request a new reset link <ArrowRight size={16} /></Link>
            </div>
          ) : (
            <form className="login-form" onSubmit={submitForm} noValidate>
              {mode === 'signup' && (
                <label className="field login-name-field" htmlFor="auth-name">
                  <span>Full name</span>
                  <input
                    ref={nameInputRef}
                    id="auth-name"
                    value={name}
                    onChange={(event) => { setName(event.target.value); clearFeedback() }}
                    placeholder="e.g. Alex Morgan"
                    autoComplete="name"
                    maxLength={60}
                    required
                    disabled={busy}
                  />
                </label>
              )}

              {mode !== 'reset' && (
                <label className="field login-name-field" htmlFor="auth-email">
                  <span>Email address</span>
                  <input
                    ref={emailInputRef}
                    id="auth-email"
                    type="email"
                    value={email}
                    onChange={(event) => { setEmail(event.target.value); clearFeedback() }}
                    placeholder="you@example.com"
                    autoComplete="email"
                    required
                    disabled={busy}
                  />
                </label>
              )}

              {(mode === 'signin' || mode === 'signup' || mode === 'reset') && (
                <label className="field login-name-field" htmlFor="auth-password">
                  <span>{mode === 'reset' ? 'New password' : 'Password'}</span>
                  <span className="login-password-control">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(event) => { setPassword(event.target.value); clearFeedback() }}
                      placeholder={mode === 'signin' ? 'Enter your password' : 'At least 8 characters'}
                      autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                      required
                      disabled={busy}
                    />
                    <button type="button" className="password-visibility" onClick={() => setShowPassword((shown) => !shown)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </span>
                </label>
              )}

              {(mode === 'signup' || mode === 'reset') && (
                <label className="field login-name-field" htmlFor="auth-confirm-password">
                  <span>Confirm password</span>
                  <span className="login-password-control">
                    <input
                      id="auth-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(event) => { setConfirmPassword(event.target.value); clearFeedback() }}
                      placeholder="Enter your password again"
                      autoComplete="new-password"
                      required
                      disabled={busy}
                    />
                    <button type="button" className="password-visibility" onClick={() => setShowConfirmPassword((shown) => !shown)} aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}>
                      {showConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </span>
                </label>
              )}

              {mode === 'signin' && <div className="login-form-options"><Link to="/forgot-password" onClick={clearFeedback}>Forgot password?</Link></div>}

              {mode === 'reset' && !authReady && (
                <p className="login-inline-hint" role="status"><LoaderCircle size={15} className="auth-spinner" /> Checking your reset link…</p>
              )}

              {validationError && <p className="login-inline-hint" role="alert">{validationError}</p>}
              {requestError && <p className="form-error login-error" role="alert">{requestError}</p>}
              {authError && mode === 'signin' && <p className="form-error login-error" role="alert">{authError}</p>}
              {authNotice && mode === 'signin' && (
                <div className="auth-switch-notice" role="alert">
                  <p>{authNotice.message}</p>
                  {authNotice.suggestSignUp && <Link className="text-button" to="/signup">Switch to Sign Up <ArrowRight size={14} /></Link>}
                </div>
              )}
              {successMessage && <p className="auth-success-message" role="status">{successMessage}</p>}

              <button type="submit" className="button button-primary login-submit" disabled={busy || (mode === 'reset' && !isPasswordRecovery)}>
                {isSubmitting ? <LoaderCircle size={17} className="auth-spinner" aria-hidden="true" /> : null}
                <span>{isSubmitting
                  ? mode === 'signin' ? 'Signing in…' : mode === 'signup' ? 'Creating account…' : mode === 'forgot' ? 'Sending link…' : 'Updating password…'
                  : mode === 'signin' ? 'Sign in'
                    : mode === 'signup' ? 'Create account'
                      : mode === 'forgot' ? successMessage ? 'Resend reset link' : 'Send reset link'
                        : 'Update password'}</span>
                {!isSubmitting && <ArrowRight size={16} aria-hidden="true" />}
              </button>

              {showGoogle && (
                <>
                  <div className="login-divider"><span>OR</span></div>
                  <button type="button" className="button button-outline login-google-button" onClick={handleGoogleSignIn} disabled={busy}>
                    {isGoogleSubmitting ? <LoaderCircle size={17} className="auth-spinner" /> : <GoogleMark />}
                    <span>{mode === 'signup' ? 'Sign up with Google' : 'Continue with Google'}</span>
                  </button>
                </>
              )}

              <p className="login-switch-link">
                {mode === 'signin' && <>New to the exchange? <Link to="/signup" onClick={clearFeedback}>Create an account</Link></>}
                {mode === 'signup' && <>Already have an account? <Link to="/login" onClick={clearFeedback}>Sign in</Link></>}
                {mode === 'forgot' && <>Remembered your password? <Link to="/login" onClick={clearFeedback}>Sign in</Link></>}
                {mode === 'reset' && <>Back to <Link to="/login">Sign in</Link></>}
              </p>
            </form>
          )}
        </section>
      </section>
    </PageMotion>
  )
}
