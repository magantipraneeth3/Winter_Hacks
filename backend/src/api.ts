import express, { type Request, type RequestHandler } from 'express'
import cors from 'cors'
import authRouter, { requireAuth } from './auth'
import { ApiError } from './errors'
import {
  assignmentStatus,
  createExchange,
  deleteExchange,
  getExchange,
  joinExchange,
  leaveExchange,
  listExchanges,
  lookupInvitation,
  participantProfile,
  removeExchangeParticipant,
  revealAssignment,
  runDraw,
  updateExchange,
  updateMyDetails,
  updateProfileName,
  updateWishlist,
} from './store'

type Handler = (req: Request, res: express.Response) => Promise<unknown>
function asyncRoute(handler: Handler): RequestHandler {
  return (req, res, next) => {
    void handler(req, res).then((result) => {
      if (!res.headersSent && result !== undefined) res.json(result)
    }).catch(next)
  }
}

function userId(req: Request) {
  if (!req.auth?.id) throw new ApiError(401, 'not_authenticated', 'Sign in to continue.')
  return req.auth.id
}

function pathParam(req: Request, name: string) {
  const value = req.params[name]
  if (typeof value !== 'string' || !value) throw new ApiError(400, 'invalid_path', `${name} is required.`)
  return value
}

const app = express()
app.disable('x-powered-by')
app.set('trust proxy', 1)
app.use(express.json({ limit: '32kb' }))
const allowedOrigins = (process.env.CORS_ORIGINS ?? 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174')
  .split(',').map((origin) => origin.trim()).filter(Boolean)
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true)
    callback(new ApiError(403, 'cors_origin_denied', 'This frontend origin is not allowed by the API.'))
  },
  allowedHeaders: ['authorization', 'content-type'],
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  maxAge: 3600,
}))

app.get('/health', (_req, res) => res.json({ ok: true, service: 'secret-santa-api' }))
app.use('/auth', authRouter)

app.get('/join', requireAuth, asyncRoute((req, res) => lookupInvitation(req.query.code)))
app.post('/join', requireAuth, asyncRoute((req) => joinExchange(userId(req), req.body?.code, req.body ?? {})))
app.patch('/profile', requireAuth, asyncRoute((req) => updateProfileName(userId(req), req.body?.name)))
app.get('/profile', requireAuth, asyncRoute((req) => participantProfile(userId(req))))
app.get('/exchanges', requireAuth, asyncRoute(async (req, res) => {
  res.json({ exchanges: await listExchanges(userId(req)) })
}))
app.post('/exchanges', requireAuth, asyncRoute((req, res) => createExchange(userId(req), req.body ?? {})))
app.get('/exchanges/:id', requireAuth, asyncRoute((req) => getExchange(pathParam(req, 'id'), userId(req))))
app.patch('/exchanges/:id', requireAuth, asyncRoute((req) => updateExchange(pathParam(req, 'id'), userId(req), req.body ?? {})))
app.delete('/exchanges/:id', requireAuth, asyncRoute((req) => deleteExchange(pathParam(req, 'id'), userId(req))))
app.post('/exchanges/:id/draw', requireAuth, asyncRoute((req) => runDraw(pathParam(req, 'id'), userId(req))))
app.get('/exchanges/:id/assignment', requireAuth, asyncRoute((req) => assignmentStatus(pathParam(req, 'id'), userId(req))))
app.post('/exchanges/:id/assignment/reveal', requireAuth, asyncRoute((req) => revealAssignment(pathParam(req, 'id'), userId(req))))
app.put('/exchanges/:id/me', requireAuth, asyncRoute((req) => updateMyDetails(pathParam(req, 'id'), userId(req), req.body ?? {})))
app.put('/exchanges/:id/me/wishlist', requireAuth, asyncRoute((req) => updateWishlist(pathParam(req, 'id'), userId(req), req.body ?? {})))
app.post('/exchanges/:id/leave', requireAuth, asyncRoute((req) => leaveExchange(pathParam(req, 'id'), userId(req))))
app.delete('/exchanges/:id/participants/:participantId', requireAuth, asyncRoute((req) =>
  removeExchangeParticipant(pathParam(req, 'id'), userId(req), pathParam(req, 'participantId')),
))

app.use((_req, res) => res.status(404).json({ error: 'route_not_found', message: 'This API route was not found.' }))
app.use((error: unknown, _req: Request, res: express.Response, _next: express.NextFunction) => {
  if (error instanceof ApiError) {
    res.status(error.statusCode).json({ error: error.code, message: error.message })
    return
  }
  if (typeof error === 'object' && error !== null && 'type' in error && error.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'invalid_json', message: 'Request body must be valid JSON.' })
    return
  }
  console.error('Secret Santa API request failed.', error)
  res.status(500).json({ error: 'internal_error', message: 'The request could not be completed.' })
})

export default app
