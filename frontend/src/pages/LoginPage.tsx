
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
type GoogleCredentialResponse = { credential?: string }

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (options: {
            client_id: string
            callback: (response: GoogleCredentialResponse) => void
          }) => void
          renderButton: (
            parent: HTMLElement,
            options: Record<string, string | number>
          ) => void
        }
      }
    }
  }
}

const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ?? ''

type LocationState = {
  from?: { pathname?: string; search?: string }
  prefillName?: string
  notice?: string
  email?: string
}

function getErrorCode(error: unknown): string {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return ''
  }

  if (typeof error.code === 'string') return error.code

  return 'name' in error && typeof error.name === 'string'
    ? error.name
    : ''
}

function describeAuthError(error: unknown): string {
  const code = getErrorCode(error)
  const message = error instanceof Error ? error.message.toLowerCase() : ''

  if (code === 'auth_not_configured' || code === 'api_not_configured') {
    return 'The API is not configured yet. Check VITE_API_BASE_URL.'
  }

  if (
    code === 'email_exists' ||
    code === 'user_already_exists' ||
    code === 'UsernameExistsException' ||
    message.includes('already registered')
  ) {
    return 'An account with this email already exists. Sign in instead.'
  }

  if (
    code === 'invalid_login_credentials' ||
    code === 'NotAuthorizedException' ||
    message.includes('incorrect username or password') ||
    message.includes('invalid login credentials')
  ) {
    return 'That email and password do not match. Check them and try again.'
  }

  if (
    code === 'email_not_confirmed' ||
    code === 'UserNotConfirmedException' ||
    code === 'user_unconfirmed'
  ) {
    return 'Please confirm your email address before signing in.'
  }

  if (
    code === 'CodeMismatchException' ||
    code === 'ExpiredCodeException'
  ) {
    return 'That confirmation code is invalid or expired. Request a new code and try again.'
  }

  if (
    code === 'weak_password' ||
    code === 'InvalidPasswordException' ||
    message.includes('password should')
  ) {
    return 'Use at least 8 characters with uppercase, lowercase, a number and a symbol.'
  }

  if (message.includes('failed to fetch')) {
    return 'Could not reach the Secret Santa API. Check your connection and API URL.'
  }

  return error instanceof Error && error.message
    ? error.message
    : 'Authentication could not be completed. Please try again.'
}

function describeGoogleError(error: unknown): string {
  const code = getErrorCode(error)
  const message = error instanceof Error ? error.message.toLowerCase() : ''

  if (code === 'provider_disabled') {
    return 'Google sign-in is not configured on the backend.'
  }

  if (message.includes('failed to fetch')) {
    return 'Could not reach Google authentication. Check your connection and Google OAuth settings.'
  }

  return error instanceof Error && error.message
    ? error.message
    : 'Google sign-in could not be completed. Please try again.'
}

// Normalize email before validation and authentication.
function normalizeEmail(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '')
    .trim()
    .toLowerCase()
}

// Validate standard email addresses.
function validEmail(value: string): boolean {
  const email = normalizeEmail(value)

  if (!email || email.length > 254) return false

  const parts = email.split('@')

  if (parts.length !== 2) return false

  const [local, domain] = parts

  if (!local || !domain || local.length > 64) return false
  if (/\s/.test(email)) return false
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
    return false
  }

  const emailRegex =
    /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i

  return emailRegex.test(email)
}

// Minimum 8 characters with uppercase, lowercase, number and symbol.
function strongPassword(value: string): boolean {
  return (
    value.length >= 8 &&
    /[A-Z]/.test(value) &&
    /[a-z]/.test(value) &&
    /[0-9]/.test(value) &&
    /[^A-Za-z0-9]/.test(value)
  )
}

function GoogleSignInButton({
  text,
  onCredential,
}: {
  text: string
  onCredential: (credential: string) => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const callbackRef = useRef(onCredential)

  useEffect(() => {
    callbackRef.current = onCredential
  }, [onCredential])

  useEffect(() => {
    if (!googleClientId || !containerRef.current) return

    let script: HTMLScriptElement | null = null
    let cancelled = false

    const render = () => {
      if (cancelled || !window.google || !containerRef.current) return

      containerRef.current.replaceChildren()

      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: (response) => {
          if (response.credential) {
            callbackRef.current(response.credential)
          }
        },
      })

      window.google.accounts.id.renderButton(containerRef.current, {
        theme: 'outline',
        size: 'large',
        text,
        shape: 'rectangular',
        width: 360,
      })
    }

    if (window.google) {
      render()
      return () => {
        cancelled = true
      }
    }

    const existing = document.getElementById(
      'google-identity-services'
    ) as HTMLScriptElement | null

    script = existing ?? document.createElement('script')

    const handleLoad = () => render()

    script.addEventListener('load', handleLoad)

    if (!existing) {
      script.id = 'google-identity-services'
      script.src = 'https://accounts.google.com/gsi/client'
      script.async = true
      script.defer = true
      document.head.appendChild(script)
    }

    return () => {
      cancelled = true
      script?.removeEventListener('load', handleLoad)
    }
  }, [text])

  return <div className="login-google-button" ref={containerRef} />
}

export default function LoginPage({
  mode,
}: {
  mode: AuthPageMode
}) {
  const navigate = useNavigate()
  const location = useLocation()

  const emailInputRef = useRef<HTMLInputElement>(null)
  const nameInputRef = useRef<HTMLInputElement>(null)

  const {
    authReady,
    authError,
    authNotice,
    clearAuthError,
    profile,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    confirmSignUp,
    resendSignUpCode,
    sendPasswordReset,
    updatePassword,
  } = useAppData()

  const locationState = location.state as LocationState | null

  const [name, setName] = useState(
    locationState?.prefillName ?? authNotice?.suggestedName ?? ''
  )

  const [email, setEmail] = useState(locationState?.email ?? '')
  const [confirmationCode, setConfirmationCode] = useState('')
  const [awaitingEmailConfirmation, setAwaitingEmailConfirmation] =
    useState(false)

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  const [validationError, setValidationError] = useState('')
  const [requestError, setRequestError] = useState('')
  const [successMessage, setSuccessMessage] = useState(
    locationState?.notice ?? ''
  )

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false)

  const fromState = locationState?.from

  const redirectTarget =
    fromState?.pathname &&
    !fromState.pathname.startsWith('/login') &&
    !fromState.pathname.startsWith('/signup') &&
    !fromState.pathname.startsWith('/forgot-password') &&
    !fromState.pathname.startsWith('/reset-password')
      ? `${fromState.pathname}${fromState.search ?? ''}`
      : '/dashboard'

  useEffect(() => {
    if (profile && mode !== 'reset') {
      navigate(redirectTarget, { replace: true })
    }
  }, [mode, navigate, profile, redirectTarget])

  const clearFeedback = () => {
    setValidationError('')
    setRequestError('')
    setSuccessMessage('')
    clearAuthError()
  }

  const submitForm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    clearFeedback()

    const normalizedEmail = normalizeEmail(email)

    if (!validEmail(email)) {
      setValidationError('Enter a valid email address.')
      emailInputRef.current?.focus()
      return
    }

    setEmail(normalizedEmail)

    if (
      mode === 'signup' &&
      !awaitingEmailConfirmation &&
      (name.trim().length < 2 || !/[A-Za-z\p{L}]/u.test(name))
    ) {
      setValidationError('Enter your full name to create an account.')
      nameInputRef.current?.focus()
      return
    }

    if (mode === 'signin' && !password) {
      setValidationError('Enter your password to continue.')
      return
    }

    if (
      mode === 'signup' &&
      !awaitingEmailConfirmation &&
      !strongPassword(password)
    ) {
      setValidationError(
        'Password must be at least 8 characters and include uppercase, lowercase, a number and a special character.'
      )
      return
    }

    if (
      (mode === 'signup' && awaitingEmailConfirmation) ||
      mode === 'reset'
    ) {
      if (!confirmationCode.trim()) {
        setValidationError('Enter the code sent to your email.')
        return
      }
    }

    if (
      (mode === 'signup' && !awaitingEmailConfirmation) ||
      mode === 'reset'
    ) {
      if (password !== confirmPassword) {
        setValidationError('Your passwords do not match.')
        return
      }

      if (!strongPassword(password)) {
        setValidationError(
          'Password must be at least 8 characters and include uppercase, lowercase, a number and a special character.'
        )
        return
      }
    }

    setIsSubmitting(true)

    try {
      if (mode === 'signin') {
        await signInWithEmail(normalizedEmail, password)
        navigate(redirectTarget, { replace: true })
      } else if (mode === 'signup') {
        if (awaitingEmailConfirmation) {
          await confirmSignUp(
            normalizedEmail,
            confirmationCode.trim(),
            password
          )

          navigate(redirectTarget, { replace: true })
        } else {
          const needsConfirmation = await signUpWithEmail(
            name.trim(),
            normalizedEmail,
            password
          )

          if (needsConfirmation) {
            setAwaitingEmailConfirmation(true)
            setSuccessMessage(
              'Enter the verification code we sent to your email address.'
            )
          } else {
            navigate(redirectTarget, { replace: true })
          }
        }
      } else if (mode === 'forgot') {
        await sendPasswordReset(normalizedEmail)

        navigate('/reset-password', {
          replace: true,
          state: {
            email: normalizedEmail,
            notice: 'Enter the password reset code we sent to your email.',
          },
        })
      } else {
        await updatePassword(
          normalizedEmail,
          confirmationCode.trim(),
          password
        )

        navigate('/login', {
          replace: true,
          state: {
            notice:
              'Your password has been updated. Sign in with your new password.',
          },
        })
      }
    } catch (error: unknown) {
      setRequestError(
        mode === 'forgot'
          ? 'We could not send a reset code right now. Check the email address and try again.'
          : describeAuthError(error)
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleResendCode = async () => {
    setRequestError('')
    setSuccessMessage('')
    setIsSubmitting(true)

    try {
      await resendSignUpCode(normalizeEmail(email))
      setSuccessMessage('A new verification code is on its way.')
    } catch (error: unknown) {
      setRequestError(describeAuthError(error))
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleGoogleSignIn = async (credential: string) => {
    clearFeedback()
    setIsGoogleSubmitting(true)

    try {
      await signInWithGoogle(credential, redirectTarget)
    } catch (error: unknown) {
      setRequestError(describeGoogleError(error))
    } finally {
      setIsGoogleSubmitting(false)
    }
  }

  const title =
    mode === 'signup'
      ? 'Join the exchange.'
      : mode === 'forgot'
        ? 'Find your way back.'
        : mode === 'reset'
          ? 'Choose a new password.'
          : 'Welcome in.'

  const subtitle =
    mode === 'signup'
      ? 'Create your account and make room for a little holiday magic.'
      : mode === 'forgot'
        ? 'Enter the email linked to your account and we’ll send a reset code.'
        : mode === 'reset'
          ? 'Enter the code sent to your email and choose a strong new password.'
          : 'Sign in to open your exchanges and wishlists.'

  const busy = isSubmitting || isGoogleSubmitting || !authReady

  const showGoogle =
    Boolean(googleClientId) &&
    (mode === 'signin' || mode === 'signup') &&
    !awaitingEmailConfirmation

  return (
    <PageMotion>
      <section
        className="login-page"
        aria-label={
          mode === 'signup'
            ? 'Secret Santa sign up'
            : 'Secret Santa sign in'
        }
      >
        <div className="login-hero">
          <p className="login-hero-eyebrow">
            <span />
            A MAGICAL CHRISTMAS GIFT EXCHANGE
          </p>

          <h1 className="login-hero-title">
            Bring your
            <br />
            people
            <br />
            <span>a little closer.</span>
          </h1>

          <p className="login-hero-caption">
            A thoughtful exchange starts with the people you love. Sign in
            to make room for a little more holiday magic.
          </p>

          <p className="login-hero-note">
            <Sparkles size={16} aria-hidden="true" />
            Good gifts begin with good company.
          </p>
        </div>

        <section className="login-card" aria-labelledby="login-title">
          <Link className="login-back-link" to="/dashboard">
            <ArrowLeft size={15} aria-hidden="true" />
            Back to overview
          </Link>

          <div className="login-card-mark" aria-hidden="true">
            <Gift size={21} />
          </div>

          <p className="login-card-kicker">YOUR SECRET SANTA SPACE</p>

          <h2 className="login-card-title" id="login-title">
            {title}
          </h2>

          <p className="login-welcome">{subtitle}</p>

          <form
            className="login-form"
            onSubmit={submitForm}
            noValidate
          >
            {mode === 'signup' && (
              <label className="field login-name-field" htmlFor="auth-name">
                <span>Full name</span>

                <input
                  ref={nameInputRef}
                  id="auth-name"
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value)
                    clearFeedback()
                  }}
                  placeholder="e.g. Alex Morgan"
                  autoComplete="name"
                  maxLength={60}
                  required
                  disabled={busy}
                />
              </label>
            )}

            <label className="field login-name-field" htmlFor="auth-email">
              <span>Email address</span>

              <input
                ref={emailInputRef}
                id="auth-email"
                type="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value)
                  clearFeedback()
                }}
                placeholder="you@example.com"
                autoComplete="email"
                required
                disabled={
                  busy ||
                  (mode === 'signup' && awaitingEmailConfirmation)
                }
                readOnly={
                  mode === 'signup' && awaitingEmailConfirmation
                }
              />
            </label>

            {((mode === 'signup' && awaitingEmailConfirmation) ||
              mode === 'reset') && (
              <label
                className="field login-name-field"
                htmlFor="auth-confirmation-code"
              >
                <span>
                  {mode === 'reset'
                    ? 'Password reset code'
                    : 'Email verification code'}
                </span>

                <input
                  id="auth-confirmation-code"
                  value={confirmationCode}
                  onChange={(event) => {
                    setConfirmationCode(event.target.value.trim())
                    clearFeedback()
                  }}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  disabled={busy}
                />
              </label>
            )}

            {(mode === 'signin' ||
              (mode === 'signup' && !awaitingEmailConfirmation) ||
              mode === 'reset') && (
              <label
                className="field login-name-field"
                htmlFor="auth-password"
              >
                <span>
                  {mode === 'reset' ? 'New password' : 'Password'}
                </span>

                <span className="login-password-control">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value)
                      clearFeedback()
                    }}
                    placeholder={
                      mode === 'signin'
                        ? 'Enter your password'
                        : 'Minimum 8 characters'
                    }
                    autoComplete={
                      mode === 'signin'
                        ? 'current-password'
                        : 'new-password'
                    }
                    required
                    disabled={busy}
                  />

                  <button
                    type="button"
                    className="password-visibility"
                    onClick={() => setShowPassword((shown) => !shown)}
                    aria-label={
                      showPassword ? 'Hide password' : 'Show password'
                    }
                  >
                    {showPassword ? (
                      <EyeOff size={17} />
                    ) : (
                      <Eye size={17} />
                    )}
                  </button>
                </span>
              </label>
            )}

            {((mode === 'signup' && !awaitingEmailConfirmation) ||
              mode === 'reset') && (
              <label
                className="field login-name-field"
                htmlFor="auth-confirm-password"
              >
                <span>Confirm password</span>

                <span className="login-password-control">
                  <input
                    id="auth-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(event) => {
                      setConfirmPassword(event.target.value)
                      clearFeedback()
                    }}
                    placeholder="Enter your password again"
                    autoComplete="new-password"
                    required
                    disabled={busy}
                  />

                  <button
                    type="button"
                    className="password-visibility"
                    onClick={() =>
                      setShowConfirmPassword((shown) => !shown)
                    }
                    aria-label={
                      showConfirmPassword
                        ? 'Hide confirm password'
                        : 'Show confirm password'
                    }
                  >
                    {showConfirmPassword ? (
                      <EyeOff size={17} />
                    ) : (
                      <Eye size={17} />
                    )}
                  </button>
                </span>
              </label>
            )}

            {mode === 'signin' && (
              <div className="login-form-options">
                <Link to="/forgot-password" onClick={clearFeedback}>
                  Forgot password?
                </Link>
              </div>
            )}

            {mode === 'signup' && awaitingEmailConfirmation && (
              <button
                type="button"
                className="text-button"
                onClick={() => void handleResendCode()}
                disabled={busy}
              >
                Resend verification code
              </button>
            )}

            {validationError && (
              <p className="login-inline-hint" role="alert">
                {validationError}
              </p>
            )}

            {requestError && (
              <p className="form-error login-error" role="alert">
                {requestError}
              </p>
            )}

            {authError && mode === 'signin' && (
              <p className="form-error login-error" role="alert">
                {authError}
              </p>
            )}

            {authNotice && mode === 'signin' && (
              <div className="auth-switch-notice" role="alert">
                <p>{authNotice.message}</p>

                {authNotice.suggestSignUp && (
                  <Link className="text-button" to="/signup">
                    Switch to Sign Up <ArrowRight size={14} />
                  </Link>
                )}
              </div>
            )}

            {successMessage && (
              <p className="auth-success-message" role="status">
                {successMessage}
              </p>
            )}

            <button
              type="submit"
              className="button button-primary login-submit"
              disabled={busy}
            >
              {isSubmitting && (
                <LoaderCircle
                  size={17}
                  className="auth-spinner"
                  aria-hidden="true"
                />
              )}

              <span>
                {isSubmitting
                  ? mode === 'signin'
                    ? 'Signing in…'
                    : mode === 'signup'
                      ? awaitingEmailConfirmation
                        ? 'Verifying email…'
                        : 'Creating account…'
                      : mode === 'forgot'
                        ? 'Sending code…'
                        : 'Updating password…'
                  : mode === 'signin'
                    ? 'Sign in'
                    : mode === 'signup'
                      ? awaitingEmailConfirmation
                        ? 'Verify email'
                        : 'Create account'
                      : mode === 'forgot'
                        ? successMessage
                          ? 'Resend reset code'
                          : 'Send reset code'
                        : 'Update password'}
              </span>

              {!isSubmitting && (
                <ArrowRight size={16} aria-hidden="true" />
              )}
            </button>

            {showGoogle && (
              <>
                <div className="login-divider">
                  <span>OR</span>
                </div>

                {isGoogleSubmitting ? (
                  <p className="login-inline-hint" role="status">
                    <LoaderCircle
                      size={16}
                      className="auth-spinner"
                    />
                    Connecting to Google…
                  </p>
                ) : (
                  <GoogleSignInButton
                    text={
                      mode === 'signup'
                        ? 'signup_with'
                        : 'continue_with'
                    }
                    onCredential={(credential) => {
                      void handleGoogleSignIn(credential)
                    }}
                  />
                )}
              </>
            )}

            <p className="login-switch-link">
              {mode === 'signin' && (
                <>
                  New to the exchange?{' '}
                  <Link to="/signup" onClick={clearFeedback}>
                    Create an account
                  </Link>
                </>
              )}

              {mode === 'signup' && !awaitingEmailConfirmation && (
                <>
                  Already have an account?{' '}
                  <Link to="/login" onClick={clearFeedback}>
                    Sign in
                  </Link>
                </>
              )}

              {mode === 'forgot' && (
                <>
                  Remembered your password?{' '}
                  <Link to="/login" onClick={clearFeedback}>
                    Sign in
                  </Link>
                </>
              )}

              {mode === 'reset' && (
                <>
                  Back to <Link to="/login">Sign in</Link>
                </>
              )}
            </p>
          </form>
        </section>
      </section>
    </PageMotion>
  )
}
