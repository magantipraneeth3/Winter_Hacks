import { randomBytes, randomInt, randomUUID } from 'node:crypto'
import { Router, type Request, type RequestHandler } from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import nodemailer from 'nodemailer'
import { OAuth2Client } from 'google-auth-library'
import { pool } from './database'
import { ApiError, fail } from './errors'

const router = Router()
const jwtSecret = process.env.JWT_SECRET ?? ''
if (jwtSecret.length < 32) throw new Error('JWT_SECRET must contain at least 32 characters.')
const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? ''
const googleClient = googleClientId ? new OAuth2Client(googleClientId) : null
const emailTransport = process.env.SMTP_URL ? nodemailer.createTransport(process.env.SMTP_URL) : null
const emailFrom = process.env.MAIL_FROM?.trim() ?? ''

export type AuthContext = { id: string; email: string }

declare global {
  namespace Express {
    interface Request { auth?: AuthContext }
  }
}

type AsyncHandler = (req: Request, res: Parameters<RequestHandler>[1]) => Promise<void>
function route(handler: AsyncHandler): RequestHandler {
  return (req, res, next) => { void handler(req, res).catch(next) }
}

function text(value: unknown, label: string, min: number, max: number) {
  if (typeof value !== 'string') fail(400, 'invalid_input', `${label} must be text.`)
  const result = value.trim()
  if (result.length < min || result.length > max) fail(400, 'invalid_input', `${label} must be ${min} to ${max} characters.`)
  return result
}

function emailValue(value: unknown) {
  const email = text(value, 'Email', 3, 254).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'invalid_email', 'Enter a valid email address.')
  return email
}

function passwordValue(value: unknown) {
  const password = text(value, 'Password', 8, 200)
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
    fail(400, 'weak_password', 'Use at least 8 characters with uppercase and lowercase letters, a number, and a symbol.')
  }
  return password
}

function createToken(user: { id: string; email: string }) {
  return jwt.sign({ email: user.email }, jwtSecret, {
    subject: user.id,
    expiresIn: '7d',
    issuer: 'secret-santa-api',
    audience: 'secret-santa-web',
  })
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  const match = req.header('authorization')?.match(/^Bearer\s+(.+)$/i)
  if (!match) return next(new ApiError(401, 'not_authenticated', 'Sign in to continue.'))
  try {
    const payload = jwt.verify(match[1], jwtSecret, { issuer: 'secret-santa-api', audience: 'secret-santa-web' })
    if (typeof payload === 'string' || typeof payload.sub !== 'string' || typeof payload.email !== 'string') {
      return next(new ApiError(401, 'not_authenticated', 'Sign in to continue.'))
    }
    req.auth = { id: payload.sub, email: payload.email }
    next()
  } catch {
    next(new ApiError(401, 'not_authenticated', 'Your session expired. Sign in again.'))
  }
}

async function sendResetLink(to: string, link: string) {
  if (!emailTransport || !emailFrom) {
    if (process.env.NODE_ENV !== 'production') {
      console.info(`[local email] ${to}: password reset link ${link}`)
      return
    }
    fail(503, 'email_not_configured', 'Password recovery email is not configured. Add SMTP_URL and MAIL_FROM on the backend service.')
  }
  await emailTransport.sendMail({
    from: emailFrom,
    to,
    subject: 'Reset your Secret Santa password',
    text: `Use this link to reset your Secret Santa password. It expires in 15 minutes: ${link}`,
    html: `<p>Use this link to reset your Secret Santa password:</p><p><a href="${link}">Reset password</a></p><p>This link expires in 15 minutes.</p>`,
  })
}

function newResetToken() { return randomBytes(32).toString('base64url') }

async function sendCode(to: string, subject: string, code: string) {
  if (!emailTransport || !emailFrom) {
    if (process.env.NODE_ENV !== 'production') {
      console.info(`[local email] ${to}: ${subject}; code ${code}`)
      return
    }
    fail(503, 'email_not_configured', 'Email delivery is not configured. Add SMTP_URL and MAIL_FROM on the backend service.')
  }
  await emailTransport.sendMail({
    from: emailFrom,
    to,
    subject,
    text: `Your Secret Santa verification code is ${code}. It expires in 15 minutes.`,
    html: `<p>Your Secret Santa verification code is <strong>${code}</strong>.</p><p>It expires in 15 minutes.</p>`,
  })
}

function newCode() { return String(randomInt(100_000, 1_000_000)) }

router.post('/signup', route(async (req, res) => {
  const name = text(req.body?.name, 'Name', 2, 60)
  const email = emailValue(req.body?.email)
  const password = passwordValue(req.body?.password)
  const id = randomUUID()
  const passwordHash = await bcrypt.hash(password, 12)
  try {
    await pool.query(
      `INSERT INTO users (id, name, email, password_hash, email_verified)
       VALUES ($1, $2, $3, $4, true)`,
      [id, name, email, passwordHash],
    )
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
      fail(409, 'email_exists', 'An account with this email already exists. Sign in instead.')
    }
    throw error
  }
  const user = { id, name, email }
  res.status(201).json({ accessToken: createToken(user), profile: { ...user, provider: 'email' } })
}))

router.post('/confirm', route(async (req, res) => {
  const email = emailValue(req.body?.email)
  const code = text(req.body?.code, 'Verification code', 6, 6)
  const result = await pool.query(
    'SELECT id, verification_code_hash, verification_expires_at FROM users WHERE email = $1 AND email_verified = false',
    [email],
  )
  const row = result.rows[0]
  if (!row || !row.verification_code_hash || !row.verification_expires_at
    || new Date(row.verification_expires_at).getTime() < Date.now()
    || !await bcrypt.compare(code, row.verification_code_hash)) {
    fail(400, 'CodeMismatchException', 'That confirmation code is invalid or expired. Request a new code and try again.')
  }
  await pool.query(
    'UPDATE users SET email_verified = true, verification_code_hash = null, verification_expires_at = null WHERE id = $1',
    [row.id],
  )
  res.json({ confirmed: true })
}))

router.post('/resend', route(async (req, res) => {
  const email = emailValue(req.body?.email)
  const result = await pool.query('SELECT id, email_verified FROM users WHERE email = $1', [email])
  const user = result.rows[0]
  if (user && !user.email_verified) {
    const code = newCode()
    const codeHash = await bcrypt.hash(code, 10)
    await pool.query(
      "UPDATE users SET verification_code_hash = $2, verification_expires_at = now() + interval '15 minutes' WHERE id = $1",
      [user.id, codeHash],
    )
    await sendCode(email, 'Your Secret Santa verification code', code)
  }
  res.json({ sent: true })
}))

router.post('/login', route(async (req, res) => {
  const email = emailValue(req.body?.email)
  const password = text(req.body?.password, 'Password', 1, 200)
  const result = await pool.query('SELECT id, name, email, password_hash, email_verified FROM users WHERE email = $1', [email])
  const user = result.rows[0]
  if (!user?.password_hash || !await bcrypt.compare(password, user.password_hash)) {
    fail(401, 'invalid_login_credentials', 'That email and password do not match. Check them and try again.')
  }
  if (!user.email_verified) fail(403, 'email_not_confirmed', 'Please confirm your email address before signing in.')
  res.json({ accessToken: createToken(user), profile: { id: user.id, name: user.name, email: user.email, provider: 'email' } })
}))

router.post('/forgot', route(async (req, res) => {
  const email = emailValue(req.body?.email)
  const result = await pool.query('SELECT id, email_verified FROM users WHERE email = $1', [email])
  const user = result.rows[0]
  if (user?.email_verified) {
    const token = newResetToken()
    const tokenHash = await bcrypt.hash(token, 10)
    await pool.query(
      "UPDATE users SET reset_code_hash = $2, reset_expires_at = now() + interval '15 minutes' WHERE id = $1",
      [user.id, tokenHash],
    )
    const configuredOrigin = process.env.FRONTEND_URL?.trim()
      || process.env.CORS_ORIGINS?.split(',')[0]?.trim()
      || (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173')
    if (!configuredOrigin) fail(503, 'frontend_not_configured', 'Set FRONTEND_URL or CORS_ORIGINS so the reset email can link back to the app.')
    const link = new URL('/reset-password', configuredOrigin)
    link.searchParams.set('email', email)
    link.searchParams.set('token', token)
    await sendResetLink(email, link.toString())
  }
  res.json({ sent: true })
}))

router.post('/reset', route(async (req, res) => {
  const email = emailValue(req.body?.email)
  const code = text(req.body?.token ?? req.body?.code, 'Password reset link token', 6, 200)
  const password = passwordValue(req.body?.password)
  const result = await pool.query(
    'SELECT id, reset_code_hash, reset_expires_at FROM users WHERE email = $1 AND email_verified = true',
    [email],
  )
  const user = result.rows[0]
  if (!user || !user.reset_code_hash || !user.reset_expires_at
    || new Date(user.reset_expires_at).getTime() < Date.now()
    || !await bcrypt.compare(code, user.reset_code_hash)) {
    fail(400, 'CodeMismatchException', 'That password reset link is invalid or expired. Request a new one and try again.')
  }
  const passwordHash = await bcrypt.hash(password, 12)
  await pool.query(
    'UPDATE users SET password_hash = $2, reset_code_hash = null, reset_expires_at = null WHERE id = $1',
    [user.id, passwordHash],
  )
  res.json({ updated: true })
}))

router.post('/google', route(async (req, res) => {
  if (!googleClient || !googleClientId) fail(503, 'provider_disabled', 'Google sign-in is not configured on the backend.')
  const credential = text(req.body?.credential, 'Google credential', 20, 6000)
  const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: googleClientId })
  const payload = ticket.getPayload()
  if (!payload?.email || !payload.email_verified) fail(401, 'invalid_google_account', 'Google could not verify this email address.')
  const email = payload.email.toLowerCase()
  const name = text(payload.name || email.split('@')[0], 'Name', 2, 60)
  const result = await pool.query(
    `INSERT INTO users (id, name, email, email_verified)
     VALUES ($1, $2, $3, true)
     ON CONFLICT (email) DO UPDATE SET email_verified = true
     RETURNING id, name, email`,
    [randomUUID(), name, email],
  )
  const user = result.rows[0]
  res.json({ accessToken: createToken(user), profile: { id: user.id, name: user.name, email: user.email, provider: 'google' } })
}))

router.get('/me', requireAuth, route(async (req, res) => {
  const result = await pool.query('SELECT id, name, email, password_hash FROM users WHERE id = $1', [req.auth?.id])
  const user = result.rows[0]
  if (!user) fail(401, 'not_authenticated', 'Sign in to continue.')
  res.json({ id: user.id, name: user.name, email: user.email, city: '', country: '', provider: user.password_hash ? 'email' : 'google' })
}))

export default router
