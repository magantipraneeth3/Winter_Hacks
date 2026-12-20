import { randomInt, randomUUID } from 'node:crypto'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb'
import { generateAssignments, type MatchParticipant } from './matching'

const tableName = process.env.TABLE_NAME
if (!tableName) throw new Error('TABLE_NAME is required.')

const database = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
})

type DbItem = Record<string, any> & { PK: string; SK: string }
type EventStatus = 'OPEN' | 'CLOSED' | 'DRAWN' | 'DELETING'
type Identity = { id: string; email: string; name: string }
type EventMeta = DbItem & {
  entity: 'EXCHANGE'
  id: string
  code: string
  name: string
  organizerId: string
  organizerName: string
  organizerEmail: string
  budgetMin: number
  budgetMax: number
  currency: 'INR' | 'USD' | 'EUR' | 'GBP'
  date: string
  deadline: string
  description: string
  city: string
  participantLimit: number
  participantCount: number
  status: EventStatus
  drawVersion?: number
  createdAt: string
}
type ParticipantItem = DbItem & {
  entity: 'PARTICIPANT'
  id: string
  name: string
  email: string
  city: string
  country: string
  joinedAt: string
  exclusions: string[]
  wishlist: Array<{ id: string; name: string; url: string; price: string; description: string }>
  preferences: string
  note: string
  revealedAt?: string
  GSI1PK: string
  GSI1SK: string
}
type AssignmentItem = DbItem & {
  entity: 'ASSIGNMENT'
  giverId: string
  recipientId: string
  drawVersion: number
  revealedAt?: string
}

export class ApiError extends Error {
  constructor(readonly statusCode: number, readonly code: string, message: string) {
    super(message)
    this.name = 'ApiError'
  }
}

const eventPk = (id: string) => `EXCHANGE#${id}`
const memberSk = (id: string) => `PARTICIPANT#${id}`
const assignmentSk = (id: string) => `ASSIGNMENT#${id}`
const codePk = (code: string) => `INVITE#${code}`

function fail(status: number, code: string, message: string): never {
  throw new ApiError(status, code, message)
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function asObject(value: unknown): Record<string, unknown> {
  return isObject(value) ? value : {}
}

function stringValue(value: unknown, field: string, min: number, max: number, allowBlank = false) {
  if (typeof value !== 'string') fail(400, 'invalid_input', `${field} must be text.`)
  const text = value.trim()
  if ((!allowBlank && text.length < min) || text.length > max) {
    fail(400, 'invalid_input', `${field} must be ${min} to ${max} characters.`)
  }
  return text
}

function numberValue(value: unknown, field: string, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    fail(400, 'invalid_input', `${field} must be a number from ${min} to ${max}.`)
  }
  return value
}

function dateValue(value: unknown, field: string) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T12:00:00Z`))) {
    fail(400, 'invalid_input', `${field} must be a valid calendar date.`)
  }
  return value
}

function eventInput(input: Record<string, unknown>) {
  const name = stringValue(input.name, 'Exchange name', 3, 80)
  const budgetMin = numberValue(input.budgetMin, 'Minimum budget', 1, 1_000_000)
  const budgetMax = numberValue(input.budgetMax, 'Maximum budget', budgetMin, 1_000_000)
  const currency = input.currency
  if (!['INR', 'USD', 'EUR', 'GBP'].includes(String(currency))) {
    fail(400, 'invalid_input', 'Choose a supported currency.')
  }
  const date = dateValue(input.date, 'Exchange date')
  const deadline = dateValue(input.deadline, 'Gift deadline')
  if (deadline > date) fail(400, 'invalid_input', 'Gift deadline must be on or before the exchange date.')
  const description = stringValue(input.description ?? '', 'Description', 0, 500, true)
  const city = stringValue(input.city, 'Location', 2, 100)
  const participantLimit = numberValue(input.participantLimit, 'Participant limit', 2, 30)
  if (!Number.isInteger(participantLimit)) fail(400, 'invalid_input', 'Participant limit must be a whole number.')
  return { name, budgetMin, budgetMax, currency: currency as EventMeta['currency'], date, deadline, description, city, participantLimit }
}

function profileName(identity: Identity) {
  return identity.name.trim() || identity.email.split('@')[0] || 'Secret Santa'
}

function participantItem(eventId: string, identity: Identity, input: { city?: string; country?: string } = {}): ParticipantItem {
  return {
    PK: eventPk(eventId),
    SK: memberSk(identity.id),
    entity: 'PARTICIPANT',
    id: identity.id,
    name: profileName(identity),
    email: identity.email,
    city: typeof input.city === 'string' ? input.city.trim().slice(0, 100) : '',
    country: typeof input.country === 'string' ? input.country.trim().slice(0, 100) : '',
    joinedAt: new Date().toISOString(),
    exclusions: [],
    wishlist: [],
    preferences: '',
    note: '',
    GSI1PK: `USER#${identity.id}`,
    GSI1SK: `EXCHANGE#${eventId}`,
  }
}

async function getItem(PK: string, SK: string) {
  const result = await database.send(new GetCommand({
    TableName: tableName,
    Key: { PK, SK },
    ConsistentRead: true,
  }))
  return result.Item as DbItem | undefined
}

async function getMeta(id: string) {
  const item = await getItem(eventPk(id), 'META') as EventMeta | undefined
  if (!item) fail(404, 'exchange_not_found', 'This exchange was not found.')
  if (item.status === 'DELETING') fail(410, 'exchange_unavailable', 'This exchange is no longer available.')
  return item
}

async function getEventItems(id: string) {
  const items: DbItem[] = []
  let cursor: Record<string, unknown> | undefined
  do {
    const result = await database.send(new QueryCommand({
      TableName: tableName,
      KeyConditionExpression: 'PK = :pk',
      ExpressionAttributeValues: { ':pk': eventPk(id) },
      ConsistentRead: true,
      ExclusiveStartKey: cursor,
    }))
    items.push(...(result.Items as DbItem[] ?? []))
    cursor = result.LastEvaluatedKey as Record<string, unknown> | undefined
  } while (cursor)
  return items
}

function eventParticipants(items: DbItem[]) {
  return items.filter((item) => item.entity === 'PARTICIPANT') as ParticipantItem[]
}

function eventAssignments(items: DbItem[]) {
  return items.filter((item) => item.entity === 'ASSIGNMENT') as AssignmentItem[]
}

function publicParticipant(person: ParticipantItem, own = false) {
  const base = {
    id: person.id,
    name: person.name,
    city: person.city,
    country: person.country,
    joinedAt: person.joinedAt,
  }
  if (!own) return { ...base, exclusions: [], wishlist: [], wishlistCount: person.wishlist.length, preferences: '', note: '' }
  return {
    ...base,
    email: person.email,
    exclusions: person.exclusions,
    wishlist: person.wishlist,
    wishlistCount: person.wishlist.length,
    preferences: person.preferences,
    note: person.note,
    ...(person.revealedAt ? { revealedAt: person.revealedAt } : {}),
  }
}

function publicExchange(meta: EventMeta, participants: ParticipantItem[], viewerId: string) {
  const own = participants.find((person) => person.id === viewerId)
  if (!own) fail(403, 'not_a_participant', 'Join this exchange to view its details.')
  return {
    id: meta.id,
    code: meta.organizerId === viewerId ? meta.code : '',
    name: meta.name,
    organizerId: meta.organizerId,
    organizerName: meta.organizerName,
    budgetMin: meta.budgetMin,
    budgetMax: meta.budgetMax,
    currency: meta.currency,
    date: meta.date,
    deadline: meta.deadline,
    description: meta.description,
    city: meta.city,
    participantLimit: meta.participantLimit,
    participantCount: meta.participantCount,
    registrationOpen: meta.status === 'OPEN',
    drawReady: Boolean(meta.drawVersion),
    drawVersion: meta.drawVersion ?? null,
    createdAt: meta.createdAt,
    participants: participants.map((person) => publicParticipant(person, person.id === viewerId)),
  }
}

export async function getExchange(id: string, viewerId: string) {
  const [meta, items] = await Promise.all([getMeta(id), getEventItems(id)])
  return publicExchange(meta, eventParticipants(items), viewerId)
}

export async function listExchanges(viewerId: string) {
  const result = await database.send(new QueryCommand({
    TableName: tableName,
    IndexName: 'ByMember',
    KeyConditionExpression: 'GSI1PK = :user',
    ExpressionAttributeValues: { ':user': `USER#${viewerId}` },
  }))
  const memberships = result.Items as ParticipantItem[] ?? []
  const uniqueIds = [...new Set(memberships.map((person) => person.PK.replace(/^EXCHANGE#/, '')))]
  const exchanges = await Promise.all(uniqueIds.map(async (id) => {
    try {
      return await getExchange(id, viewerId)
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 404) return null
      throw error
    }
  }))
  return exchanges.filter(Boolean).sort((a, b) => String(b?.createdAt).localeCompare(String(a?.createdAt)))
}

export async function lookupInvitation(codeInput: unknown) {
  const code = typeof codeInput === 'string' ? codeInput.trim().toUpperCase() : ''
  if (!/^[A-HJ-NP-Z2-9]{8}$/.test(code)) fail(404, 'invitation_not_found', 'We could not find that invitation code.')
  const invite = await getItem(codePk(code), 'LOOKUP')
  if (!invite || typeof invite.eventId !== 'string') fail(404, 'invitation_not_found', 'We could not find that invitation code.')
  const meta = await getMeta(invite.eventId)
  return {
    id: meta.id,
    code: meta.code,
    name: meta.name,
    organizerName: meta.organizerName,
    city: meta.city,
    date: meta.date,
    participantCount: meta.participantCount,
    participantLimit: meta.participantLimit,
    registrationOpen: meta.status === 'OPEN',
    drawReady: Boolean(meta.drawVersion),
  }
}

function invitationCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join('')
}

export async function createExchange(identity: Identity, input: Record<string, unknown>) {
  const fields = eventInput(input)
  const eventId = randomUUID()
  const organizer = participantItem(eventId, identity, { city: input.organizerCity as string | undefined })
  const meta: EventMeta = {
    PK: eventPk(eventId),
    SK: 'META',
    entity: 'EXCHANGE',
    id: eventId,
    code: '',
    ...fields,
    organizerId: identity.id,
    organizerName: profileName(identity),
    organizerEmail: identity.email,
    participantCount: 1,
    status: 'OPEN',
    createdAt: new Date().toISOString(),
  }
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = invitationCode()
    meta.code = code
    try {
      await database.send(new TransactWriteCommand({
        TransactItems: [
          { Put: { TableName: tableName, Item: meta, ConditionExpression: 'attribute_not_exists(PK)' } },
          { Put: { TableName: tableName, Item: organizer, ConditionExpression: 'attribute_not_exists(PK)' } },
          {
            Put: {
              TableName: tableName,
              Item: { PK: codePk(code), SK: 'LOOKUP', entity: 'INVITATION', eventId, createdAt: meta.createdAt },
              ConditionExpression: 'attribute_not_exists(PK)',
            },
          },
        ],
      }))
      return publicExchange(meta, [organizer], identity.id)
    } catch (error) {
      if (attempt === 7) throw error
    }
  }
  fail(500, 'create_failed', 'The exchange could not be created.')
}

export async function joinExchange(identity: Identity, codeInput: unknown, input: Record<string, unknown>) {
  const code = typeof codeInput === 'string' ? codeInput.trim().toUpperCase() : ''
  const invite = await getItem(codePk(code), 'LOOKUP')
  if (!invite || typeof invite.eventId !== 'string') fail(404, 'invitation_not_found', 'We could not find that invitation code.')
  const meta = await getMeta(invite.eventId)
  const existing = await getItem(eventPk(meta.id), memberSk(identity.id)) as ParticipantItem | undefined
  if (existing) return getExchange(meta.id, identity.id)
  if (meta.status !== 'OPEN' || meta.drawVersion) fail(409, 'registration_closed', 'Registration for this exchange is closed.')
  if (meta.participantCount >= meta.participantLimit) fail(409, 'exchange_full', 'This exchange has reached its participant limit.')
  const participant = participantItem(meta.id, identity, {
    city: typeof input.city === 'string' ? input.city : '',
    country: typeof input.country === 'string' ? input.country : '',
  })
  try {
    await database.send(new TransactWriteCommand({
      TransactItems: [
        {
          Update: {
            TableName: tableName,
            Key: { PK: eventPk(meta.id), SK: 'META' },
            UpdateExpression: 'SET participantCount = participantCount + :one',
            ConditionExpression: '#status = :open AND participantCount < participantLimit AND attribute_not_exists(drawVersion)',
            ExpressionAttributeNames: { '#status': 'status' },
            ExpressionAttributeValues: { ':one': 1, ':open': 'OPEN' },
          },
        },
        {
          Put: {
            TableName: tableName,
            Item: participant,
            ConditionExpression: 'attribute_not_exists(PK)',
          },
        },
      ],
    }))
  } catch {
    const alreadyJoined = await getItem(eventPk(meta.id), memberSk(identity.id))
    if (!alreadyJoined) fail(409, 'registration_closed', 'Registration closed or the exchange reached its participant limit.')
  }
  return getExchange(meta.id, identity.id)
}

export async function updateExchange(id: string, actorId: string, input: Record<string, unknown>) {
  const meta = await getMeta(id)
  if (meta.organizerId !== actorId) fail(403, 'organizer_required', 'Only the organizer can change exchange details.')
  if (meta.drawVersion) fail(409, 'draw_locked', 'Exchange settings cannot be changed after the draw.')

  const next: Record<string, unknown> = {}
  const allowed = ['name', 'budgetMin', 'budgetMax', 'currency', 'date', 'deadline', 'description', 'city', 'participantLimit', 'registrationOpen']
  for (const field of allowed) if (Object.hasOwn(input, field)) next[field] = input[field]
  if (Object.keys(next).length === 0) return getExchange(id, actorId)

  const candidate = eventInput({ ...meta, ...next })
  if (candidate.participantLimit < meta.participantCount) {
    fail(409, 'participant_limit_too_low', 'Participant limit cannot be lower than the current participant count.')
  }
  const registrationOpen = Object.hasOwn(next, 'registrationOpen') ? next.registrationOpen : meta.status === 'OPEN'
  if (typeof registrationOpen !== 'boolean') fail(400, 'invalid_input', 'Registration status must be boolean.')
  const status: EventStatus = registrationOpen ? 'OPEN' : 'CLOSED'
  const values: Record<string, unknown> = { ':organizer': actorId, ':openStatus': 'OPEN', ':closedStatus': 'CLOSED', ':nextStatus': status }
  const names: Record<string, string> = { '#organizer': 'organizerId', '#status': 'status' }
  const sets = ['#status = :nextStatus']
  for (const field of ['name', 'budgetMin', 'budgetMax', 'currency', 'date', 'deadline', 'description', 'city', 'participantLimit']) {
    if (!Object.hasOwn(next, field)) continue
    names[`#${field}`] = field
    values[`:${field}`] = (candidate as Record<string, unknown>)[field]
    sets.push(`#${field} = :${field}`)
  }
  try {
    await database.send(new UpdateCommand({
      TableName: tableName,
      Key: { PK: eventPk(id), SK: 'META' },
      UpdateExpression: `SET ${sets.join(', ')}`,
      ConditionExpression: '#organizer = :organizer AND (#status = :openStatus OR #status = :closedStatus) AND attribute_not_exists(drawVersion)',
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: values,
    }))
  } catch {
    fail(409, 'exchange_changed', 'This exchange changed while you were editing it. Refresh and try again.')
  }
  return getExchange(id, actorId)
}

export async function updateMyDetails(id: string, userId: string, input: Record<string, unknown>) {
  const meta = await getMeta(id)
  const items = await getEventItems(id)
  const roster = eventParticipants(items)
  const person = roster.find((entry) => entry.id === userId)
  if (!person) fail(403, 'not_a_participant', 'Join this exchange to update your details.')
  const updates: Record<string, unknown> = {}
  for (const field of ['city', 'country', 'preferences', 'note']) {
    if (Object.hasOwn(input, field)) updates[field] = stringValue(input[field], field, 0, field === 'preferences' || field === 'note' ? 1000 : 100, true)
  }
  if (Object.hasOwn(input, 'exclusions')) {
    if (meta.drawVersion) fail(409, 'draw_locked', 'Exclusions cannot be changed after the draw.')
    const exclusions = input.exclusions
    if (!Array.isArray(exclusions) || exclusions.length > roster.length || exclusions.some((value) => typeof value !== 'string')) {
      fail(400, 'invalid_input', 'Exclusions must be participant IDs from this exchange.')
    }
    const unique = [...new Set(exclusions as string[])]
    if (unique.includes(userId) || unique.some((target) => !roster.some((entry) => entry.id === target))) {
      fail(400, 'invalid_input', 'Exclusions must refer to other participants in this exchange.')
    }
    updates.exclusions = unique
  }
  if (Object.keys(updates).length === 0) return publicExchange(meta, roster, userId)
  const names: Record<string, string> = {}
  const values: Record<string, unknown> = { ':user': userId }
  const sets: string[] = []
  for (const [field, value] of Object.entries(updates)) {
    names[`#${field}`] = field
    values[`:${field}`] = value
    sets.push(`#${field} = :${field}`)
  }
  const transactItems: Array<Record<string, unknown>> = [
    {
      Update: {
        TableName: tableName,
        Key: { PK: eventPk(id), SK: memberSk(userId) },
        UpdateExpression: `SET ${sets.join(', ')}`,
        ConditionExpression: 'attribute_exists(PK)',
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
      },
    },
  ]
  if (Object.hasOwn(updates, 'exclusions')) {
    transactItems.push({
      ConditionCheck: {
        TableName: tableName,
        Key: { PK: eventPk(id), SK: 'META' },
        ConditionExpression: 'attribute_not_exists(drawVersion) AND #status <> :drawn',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: { ':drawn': 'DRAWN' },
      },
    })
  }
  try {
    await database.send(new TransactWriteCommand({ TransactItems: transactItems as never }))
  } catch {
    fail(409, 'participant_changed', 'Your exchange details changed. Refresh the page and try again.')
  }
  return getExchange(id, userId)
}

export async function updateWishlist(id: string, userId: string, input: Record<string, unknown>) {
  const items = input.items
  if (!Array.isArray(items) || items.length > 30) fail(400, 'invalid_input', 'A wishlist can contain up to 30 gift ideas.')
  const normalized = items.map((raw) => {
    if (!isObject(raw)) fail(400, 'invalid_input', 'Each wishlist item must be an object.')
    const name = stringValue(raw.name, 'Gift idea', 1, 100)
    const idValue = stringValue(raw.id, 'Gift idea ID', 1, 80)
    const url = stringValue(raw.url ?? '', 'Gift URL', 0, 2048, true)
    if (url) {
      try {
        const parsed = new URL(url)
        if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error()
      } catch {
        fail(400, 'invalid_input', 'Gift URLs must use http or https.')
      }
    }
    return {
      id: idValue,
      name,
      url,
      price: stringValue(raw.price ?? '', 'Estimated price', 0, 40, true),
      description: stringValue(raw.description ?? '', 'Gift description', 0, 400, true),
    }
  })
  if (new Set(normalized.map((item) => item.id)).size !== normalized.length) {
    fail(400, 'invalid_input', 'Wishlist item IDs must be unique.')
  }
  const existing = await getItem(eventPk(id), memberSk(userId))
  if (!existing) fail(403, 'not_a_participant', 'Join this exchange to update your wishlist.')
  await database.send(new UpdateCommand({
    TableName: tableName,
    Key: { PK: eventPk(id), SK: memberSk(userId) },
    UpdateExpression: 'SET wishlist = :wishlist',
    ConditionExpression: 'attribute_exists(PK)',
    ExpressionAttributeValues: { ':wishlist': normalized },
  }))
  return getExchange(id, userId)
}

export async function deleteExchange(id: string, actorId: string) {
  const meta = await getMeta(id)
  if (meta.organizerId !== actorId) fail(403, 'organizer_required', 'Only the organizer can delete this exchange.')
  const items = await getEventItems(id)
  const deletes: Array<{ Delete: Record<string, unknown> }> = items.map((item) => ({ Delete: { TableName: tableName, Key: { PK: item.PK, SK: item.SK } } }))
  if (meta.code) deletes.push({ Delete: { TableName: tableName, Key: { PK: codePk(meta.code), SK: 'LOOKUP' } } })
  if (deletes.length > 100) fail(409, 'exchange_too_large', 'This exchange is too large to delete in one safe operation.')
  const metaDelete = deletes.find((entry) => (entry.Delete.Key as { SK?: string }).SK === 'META')
  if (metaDelete) {
    let condition = 'organizerId = :organizer AND participantCount = :count AND #status = :status'
    metaDelete.Delete.ExpressionAttributeNames = { '#status': 'status' }
    const conditionValues: Record<string, unknown> = {
      ':organizer': actorId,
      ':count': meta.participantCount,
      ':status': meta.status,
    }
    if (meta.drawVersion) {
      condition += ' AND drawVersion = :version'
      conditionValues[':version'] = meta.drawVersion
    } else {
      condition += ' AND attribute_not_exists(drawVersion)'
    }
    metaDelete.Delete.ConditionExpression = condition
    metaDelete.Delete.ExpressionAttributeValues = conditionValues
  }
  try {
    await database.send(new TransactWriteCommand({ TransactItems: deletes as never }))
  } catch {
    fail(409, 'exchange_changed', 'The exchange changed while it was being deleted. Refresh and try again.')
  }
  return { deleted: true }
}

export async function runDraw(id: string, actorId: string) {
  const meta = await getMeta(id)
  if (meta.organizerId !== actorId) fail(403, 'organizer_required', 'Only the organizer can run the draw.')
  if (meta.drawVersion) fail(409, 'draw_already_complete', 'The Secret Santa draw has already been completed.')
  if (meta.status !== 'CLOSED') fail(409, 'registration_open', 'Close registration before running the draw.')
  const items = await getEventItems(id)
  const participants = eventParticipants(items)
  if (participants.length < 2) fail(409, 'too_few_participants', 'At least two participants are required.')
  const assignments = generateAssignments(participants.map((person) => ({ id: person.id, exclusions: person.exclusions })))
  if (!assignments) fail(409, 'no_valid_draw', 'No valid draw fits these exclusions. Ask participants to adjust their exclusions and try again.')
  const drawVersion = 1
  const writes: Array<Record<string, unknown>> = Object.entries(assignments).map(([giverId, recipientId]) => ({
    Put: {
      TableName: tableName,
      Item: {
        PK: eventPk(id),
        SK: assignmentSk(giverId),
        entity: 'ASSIGNMENT',
        giverId,
        recipientId,
        drawVersion,
      },
      ConditionExpression: 'attribute_not_exists(PK)',
    },
  }))
  writes.unshift({
    Update: {
      TableName: tableName,
      Key: { PK: eventPk(id), SK: 'META' },
      UpdateExpression: 'SET #status = :drawn, drawVersion = :version',
      ConditionExpression: '#status = :closed AND attribute_not_exists(drawVersion) AND participantCount = :count',
      ExpressionAttributeNames: { '#status': 'status' },
      ExpressionAttributeValues: { ':drawn': 'DRAWN', ':closed': 'CLOSED', ':version': drawVersion, ':count': participants.length },
    },
  })
  try {
    await database.send(new TransactWriteCommand({ TransactItems: writes as never }))
  } catch {
    fail(409, 'draw_race', 'The exchange changed while the draw was starting. Refresh and try again.')
  }
  return { drawReady: true, drawVersion }
}

export async function getAssignmentStatus(id: string, userId: string) {
  const meta = await getMeta(id)
  const participant = await getItem(eventPk(id), memberSk(userId)) as ParticipantItem | undefined
  if (!participant) fail(403, 'not_a_participant', 'Join this exchange to view your assignment.')
  if (!meta.drawVersion) return { drawReady: false, revealed: false }
  const assignment = await getItem(eventPk(id), assignmentSk(userId)) as AssignmentItem | undefined
  if (!assignment) fail(409, 'assignment_missing', 'Your assignment is not available. Contact the organizer.')
  return { drawReady: true, revealed: Boolean(assignment.revealedAt), drawVersion: assignment.drawVersion }
}

export async function revealAssignment(id: string, userId: string) {
  const meta = await getMeta(id)
  const [assignment, items] = await Promise.all([
    getItem(eventPk(id), assignmentSk(userId)) as Promise<AssignmentItem | undefined>,
    getEventItems(id),
  ])
  if (!meta.drawVersion || !assignment) fail(409, 'assignment_unavailable', 'Your assignment is not ready yet.')
  const participants = eventParticipants(items)
  const recipient = participants.find((person) => person.id === assignment.recipientId)
  if (!recipient) fail(409, 'recipient_unavailable', 'Your recipient is no longer in this exchange.')
  if (!assignment.revealedAt) {
    const revealedAt = new Date().toISOString()
    try {
      await database.send(new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: tableName,
              Key: { PK: eventPk(id), SK: assignmentSk(userId) },
              UpdateExpression: 'SET revealedAt = :revealedAt',
              ConditionExpression: 'drawVersion = :version AND recipientId = :recipient AND attribute_not_exists(revealedAt)',
              ExpressionAttributeValues: { ':revealedAt': revealedAt, ':version': meta.drawVersion, ':recipient': assignment.recipientId },
            },
          },
          {
            Update: {
              TableName: tableName,
              Key: { PK: eventPk(id), SK: memberSk(userId) },
              UpdateExpression: 'SET revealedAt = :revealedAt',
              ConditionExpression: 'attribute_exists(PK)',
              ExpressionAttributeValues: { ':revealedAt': revealedAt },
            },
          },
        ],
      }))
    } catch {
      const fresh = await getItem(eventPk(id), assignmentSk(userId)) as AssignmentItem | undefined
      if (!fresh?.revealedAt) fail(409, 'assignment_changed', 'The draw changed while revealing. Refresh and try again.')
    }
  }
  return {
    drawReady: true,
    revealed: true,
    drawVersion: assignment.drawVersion,
    recipient: {
      id: recipient.id,
      name: recipient.name,
      email: recipient.email,
      city: recipient.city,
      country: recipient.country,
      wishlist: recipient.wishlist,
      preferences: recipient.preferences,
      note: recipient.note,
    },
  }
}

async function removeParticipant(id: string, actorId: string, targetId: string, allowSelf = false) {
  const meta = await getMeta(id)
  const organizerAction = meta.organizerId === actorId
  const selfAction = allowSelf && actorId === targetId
  if (!organizerAction && !selfAction) fail(403, 'organizer_required', 'Only the organizer can remove another participant.')
  if (targetId === meta.organizerId) fail(409, 'cannot_remove_organizer', 'The organizer cannot leave or be removed from this exchange.')
  const items = await getEventItems(id)
  const participants = eventParticipants(items)
  const target = participants.find((person) => person.id === targetId)
  if (!target) fail(404, 'participant_not_found', 'That participant is not in this exchange.')
  if (selfAction && meta.drawVersion) fail(409, 'draw_locked', 'Ask the organizer to handle a late dropout after the draw.')
  const assignments = eventAssignments(items)
  const remaining = participants.filter((person) => person.id !== targetId)
  const nextVersion = meta.drawVersion ? meta.drawVersion + 1 : 0
  let nextAssignments: Record<string, string> | null = null
  let fixedAssignments: Record<string, string> = {}

  if (meta.drawVersion) {
    const assignmentMap = new Map(assignments.map((item) => [item.giverId, item]))
    if (participants.some((person) => !assignmentMap.has(person.id))) {
      fail(409, 'assignment_missing', 'The draw data is incomplete. No participants were removed.')
    }
    const fixed: Record<string, string> = {}
    for (const assignment of assignments) {
      if (assignment.giverId !== targetId && assignment.revealedAt) {
        if (assignment.recipientId === targetId) {
          fail(409, 'dropout_already_revealed', 'This participant has already been revealed as someone’s recipient. Removing them now would expose a changed assignment, so no changes were made.')
        }
        fixed[assignment.giverId] = assignment.recipientId
      }
    }
    fixedAssignments = fixed
    const matchingParticipants: MatchParticipant[] = remaining.map((person) => ({
      id: person.id,
      exclusions: person.exclusions.filter((excludedId) => excludedId !== targetId),
    }))
    nextAssignments = generateAssignments(matchingParticipants, fixed)
    if (!nextAssignments) {
      fail(409, 'no_safe_rematch', 'No valid rematch preserves everyone who has already revealed. No changes were made.')
    }
  }

  const transactItems: Array<Record<string, unknown>> = [
    {
      Update: {
        TableName: tableName,
        Key: { PK: eventPk(id), SK: 'META' },
        UpdateExpression: meta.drawVersion
          ? 'SET participantCount = participantCount - :one, drawVersion = :nextVersion'
          : 'SET participantCount = participantCount - :one',
        ConditionExpression: meta.drawVersion
          ? 'organizerId = :actor AND #status = :drawn AND drawVersion = :version AND participantCount = :count'
          : 'organizerId = :actor AND #status <> :drawn AND attribute_not_exists(drawVersion) AND participantCount = :count',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':one': 1,
          ':actor': meta.organizerId,
          ':drawn': 'DRAWN',
          ':count': meta.participantCount,
          ...(meta.drawVersion ? { ':version': meta.drawVersion, ':nextVersion': nextVersion } : {}),
        },
      },
    },
    {
      Delete: {
        TableName: tableName,
        Key: { PK: eventPk(id), SK: memberSk(targetId) },
        ConditionExpression: 'attribute_exists(PK)',
      },
    },
  ]

  if (meta.drawVersion) {
    transactItems.push({
      Delete: {
        TableName: tableName,
        Key: { PK: eventPk(id), SK: assignmentSk(targetId) },
        ConditionExpression: 'drawVersion = :version',
        ExpressionAttributeValues: { ':version': meta.drawVersion },
      },
    })
    for (const [giverId, recipientId] of Object.entries(nextAssignments ?? {})) {
      if (giverId === targetId) continue
      const old = assignments.find((assignment) => assignment.giverId === giverId)
      if (!old) continue
      const isFixed = Object.hasOwn(fixedAssignments, giverId)
      transactItems.push({
        Update: {
          TableName: tableName,
          Key: { PK: eventPk(id), SK: assignmentSk(giverId) },
          UpdateExpression: isFixed
            ? 'SET drawVersion = :nextVersion'
            : 'SET recipientId = :recipient, drawVersion = :nextVersion',
          ConditionExpression: isFixed
            ? 'recipientId = :oldRecipient AND revealedAt = :revealedAt AND drawVersion = :version'
            : 'drawVersion = :version AND attribute_not_exists(revealedAt)',
          ExpressionAttributeValues: {
            ':nextVersion': nextVersion,
            ':version': meta.drawVersion,
            ...(isFixed
              ? { ':oldRecipient': recipientId, ':revealedAt': old.revealedAt }
              : { ':recipient': recipientId }),
          },
        },
      })
    }
  }

  for (const person of remaining) {
    if (!person.exclusions.includes(targetId)) continue
    const exclusions = person.exclusions.filter((excludedId) => excludedId !== targetId)
    transactItems.push({
      Update: {
        TableName: tableName,
        Key: { PK: eventPk(id), SK: memberSk(person.id) },
        UpdateExpression: 'SET exclusions = :nextExclusions',
        ConditionExpression: 'joinedAt = :joinedAt AND exclusions = :oldExclusions',
        ExpressionAttributeValues: {
          ':nextExclusions': exclusions,
          ':oldExclusions': person.exclusions,
          ':joinedAt': person.joinedAt,
        },
      },
    })
  }

  if (transactItems.length > 100) fail(409, 'exchange_too_large', 'No changes were made because the exchange is too large for a safe update.')
  try {
    await database.send(new TransactWriteCommand({ TransactItems: transactItems as never }))
  } catch {
    fail(409, 'exchange_changed', 'No changes were made because the exchange changed at the same time. Refresh and try again.')
  }
  return { removed: true, rematched: Boolean(meta.drawVersion), drawVersion: meta.drawVersion ? nextVersion : null }
}

export async function leaveExchange(id: string, userId: string) {
  await removeParticipant(id, userId, userId, true)
  return { left: true }
}

export async function removeExchangeParticipant(id: string, actorId: string, targetId: string) {
  return removeParticipant(id, actorId, targetId)
}

export async function updateProfileName(userId: string, nameInput: unknown) {
  const name = stringValue(nameInput, 'Display name', 2, 60)
  const result = await database.send(new QueryCommand({
    TableName: tableName,
    IndexName: 'ByMember',
    KeyConditionExpression: 'GSI1PK = :user',
    ExpressionAttributeValues: { ':user': `USER#${userId}` },
  }))
  const memberships = result.Items as ParticipantItem[] ?? []
  for (const membership of memberships) {
    const id = membership.PK.replace(/^EXCHANGE#/, '')
    const meta = await getMeta(id)
    const writes: Array<Record<string, unknown>> = [
      {
        Update: {
          TableName: tableName,
          Key: { PK: eventPk(id), SK: memberSk(userId) },
          UpdateExpression: 'SET #name = :name',
          ConditionExpression: 'attribute_exists(PK)',
          ExpressionAttributeNames: { '#name': 'name' },
          ExpressionAttributeValues: { ':name': name },
        },
      },
    ]
    if (meta.organizerId === userId) {
      writes.push({
        Update: {
          TableName: tableName,
          Key: { PK: eventPk(id), SK: 'META' },
          UpdateExpression: 'SET organizerName = :name',
          ConditionExpression: 'organizerId = :user',
          ExpressionAttributeValues: { ':name': name, ':user': userId },
        },
      })
    }
    await database.send(new TransactWriteCommand({ TransactItems: writes as never }))
  }
  return { id: userId, name }
}
