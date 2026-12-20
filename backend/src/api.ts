import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda'
import {
  ApiError,
  createExchange,
  deleteExchange,
  getAssignmentStatus,
  getExchange,
  joinExchange,
  leaveExchange,
  listExchanges,
  lookupInvitation,
  removeExchangeParticipant,
  revealAssignment,
  runDraw,
  updateExchange,
  updateMyDetails,
  updateProfileName,
  updateWishlist,
} from './store'

function json(statusCode: number, body: unknown): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode,
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body),
  }
}

type AuthenticatedApiEvent = APIGatewayProxyEventV2 & {
  requestContext: APIGatewayProxyEventV2['requestContext'] & {
    authorizer?: { jwt?: { claims?: Record<string, unknown> } }
  }
}

function identityFrom(event: AuthenticatedApiEvent) {
  const claims = event.requestContext.authorizer?.jwt?.claims ?? {}
  const id = typeof claims.sub === 'string' ? claims.sub : ''
  if (!id) throw new ApiError(401, 'unauthorized', 'Sign in to continue.')
  return {
    id,
    email: typeof claims.email === 'string' ? claims.email : '',
    name: typeof claims.name === 'string' ? claims.name : '',
  }
}

function bodyFrom(event: APIGatewayProxyEventV2) {
  if (!event.body) return {}
  if (event.body.length > 32_000) throw new ApiError(413, 'body_too_large', 'This request is too large.')
  try {
    const parsed: unknown = JSON.parse(event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new ApiError(400, 'invalid_input', 'Request body must be a JSON object.')
    }
    return parsed as Record<string, unknown>
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(400, 'invalid_json', 'Request body must be valid JSON.')
  }
}

function requiredPath(value: string | undefined, label: string) {
  if (!value) throw new ApiError(400, 'invalid_path', `${label} is required.`)
  return value
}

export async function handler(event: AuthenticatedApiEvent): Promise<APIGatewayProxyStructuredResultV2> {
  try {
    const method = event.requestContext.http.method.toUpperCase()
    const path = event.rawPath.replace(/\/+$/, '') || '/'
    if (method === 'GET' && path === '/health') return json(200, { ok: true, service: 'secret-santa-api' })
    const identity = identityFrom(event)
    const body = bodyFrom(event)

    if (path === '/join') {
      if (method === 'GET') return json(200, await lookupInvitation(event.queryStringParameters?.code))
      if (method === 'POST') return json(200, await joinExchange(identity, body.code, body))
    }
    if (path === '/profile' && method === 'PATCH') {
      return json(200, await updateProfileName(identity.id, body.name))
    }
    if (path === '/exchanges') {
      if (method === 'GET') return json(200, { exchanges: await listExchanges(identity.id) })
      if (method === 'POST') return json(201, await createExchange(identity, body))
    }

    const id = event.pathParameters?.id
    const eventId = requiredPath(id, 'Exchange ID')
    if (event.pathParameters?.participantId && method === 'DELETE') {
      return json(200, await removeExchangeParticipant(
        eventId,
        identity.id,
        requiredPath(event.pathParameters.participantId, 'Participant ID'),
      ))
    }
    const suffix = path.slice(`/exchanges/${eventId}`.length)
    if (suffix === '' || suffix === '/') {
      if (method === 'GET') return json(200, await getExchange(eventId, identity.id))
      if (method === 'PATCH') return json(200, await updateExchange(eventId, identity.id, body))
      if (method === 'DELETE') return json(200, await deleteExchange(eventId, identity.id))
    }
    if (suffix === '/draw' && method === 'POST') return json(200, await runDraw(eventId, identity.id))
    if (suffix === '/assignment' && method === 'GET') {
      const status = await getAssignmentStatus(eventId, identity.id)
      return json(200, status.revealed ? await revealAssignment(eventId, identity.id) : status)
    }
    if (suffix === '/assignment/reveal' && method === 'POST') {
      return json(200, await revealAssignment(eventId, identity.id))
    }
    if (suffix === '/me' && method === 'PUT') return json(200, await updateMyDetails(eventId, identity.id, body))
    if (suffix === '/me/wishlist' && method === 'PUT') return json(200, await updateWishlist(eventId, identity.id, body))
    if (suffix === '/leave' && method === 'POST') return json(200, await leaveExchange(eventId, identity.id))

    throw new ApiError(404, 'route_not_found', 'This API route was not found.')
  } catch (error) {
    if (error instanceof ApiError) return json(error.statusCode, { error: error.code, message: error.message })
    console.error('Secret Santa API request failed.', error)
    return json(500, { error: 'internal_error', message: 'The request could not be completed.' })
  }
}
