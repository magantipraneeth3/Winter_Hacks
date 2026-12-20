import { randomInt, randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { inTransaction, pool } from './database'
import { ApiError, fail } from './errors'
import { generateAssignments, type MatchParticipant } from './matching'

type Input = Record<string, unknown>
type WishlistItem = { id: string; name: string; url: string; price: string; description: string }
type ParticipantRow = {
  user_id: string; name: string; email: string; city: string; country: string; joined_at: string
  exclusions: string[]; wishlist: WishlistItem[]; preferences: string; note: string; revealed_at: string | null
  wishlist_count: number
}
type ExchangeRow = {
  id: string; code: string; name: string; organizer_id: string; organizer_name: string; organizer_email: string
  budget_min: string; budget_max: string; currency: string; exchange_date: string; deadline: string
  description: string; city: string; participant_limit: number; participant_count: number
  status: 'OPEN' | 'CLOSED' | 'DRAWN'; draw_version: number | null; created_at: string
}

const currencies = ['INR', 'USD', 'EUR', 'GBP']
const exchangeSelect = `
  SELECT e.*, owner.name AS organizer_name, owner.email AS organizer_email,
    count(p.user_id)::integer AS participant_count
  FROM exchanges e
  JOIN users owner ON owner.id = e.organizer_id
  LEFT JOIN participants p ON p.exchange_id = e.id
`

function object(value: unknown): Input { return value && typeof value === 'object' && !Array.isArray(value) ? value as Input : {} }
function string(value: unknown, label: string, min: number, max: number, blank = false) {
  if (typeof value !== 'string') fail(400, 'invalid_input', `${label} must be text.`)
  const result = value.trim()
  if ((!blank && result.length < min) || result.length > max) fail(400, 'invalid_input', `${label} must be ${min} to ${max} characters.`)
  return result
}
function number(value: unknown, label: string, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) fail(400, 'invalid_input', `${label} must be a number from ${min} to ${max}.`)
  return value
}
function date(value: unknown, label: string) {
  if (typeof value !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) fail(400, 'invalid_input', `${label} must be a valid date.`)
  const parsed = new Date(`${value}T00:00:00.000Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) fail(400, 'invalid_input', `${label} must be a valid date.`)
  return value
}
function eventInput(input: Input) {
  const name = string(input.name, 'Exchange name', 3, 80)
  const budgetMin = number(input.budgetMin, 'Minimum budget', 1, 1_000_000)
  const budgetMax = number(input.budgetMax, 'Maximum budget', budgetMin, 1_000_000)
  const currency = string(input.currency, 'Currency', 3, 3)
  if (!currencies.includes(currency)) fail(400, 'invalid_input', 'Choose a supported currency.')
  const exchangeDate = date(input.date, 'Exchange date')
  const deadline = date(input.deadline, 'Gift deadline')
  if (deadline > exchangeDate) fail(400, 'invalid_input', 'Gift deadline must be on or before the exchange date.')
  const description = string(input.description ?? '', 'Description', 0, 500, true)
  const city = string(input.city, 'Location', 2, 100)
  const participantLimit = number(input.participantLimit, 'Participant limit', 2, 30)
  if (!Number.isInteger(participantLimit)) fail(400, 'invalid_input', 'Participant limit must be a whole number.')
  const organizerCity = string(input.organizerCity ?? '', 'Your city', 0, 100, true)
  return { name, budgetMin, budgetMax, currency, exchangeDate, deadline, description, city, participantLimit, organizerCity }
}
function invitationCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join('')
}
function exchangeJson(meta: ExchangeRow, people: ParticipantRow[], viewerId: string) {
  const own = people.find((person) => person.user_id === viewerId)
  if (!own) fail(403, 'not_a_participant', 'Join this exchange to view its details.')
  return {
    id: meta.id,
    code: meta.organizer_id === viewerId ? meta.code : '',
    name: meta.name,
    organizerId: meta.organizer_id,
    organizerName: meta.organizer_name,
    organizerEmail: meta.organizer_id === viewerId ? meta.organizer_email : '',
    budgetMin: Number(meta.budget_min),
    budgetMax: Number(meta.budget_max),
    currency: meta.currency,
    date: String(meta.exchange_date).slice(0, 10),
    deadline: String(meta.deadline).slice(0, 10),
    description: meta.description,
    city: meta.city,
    participantLimit: meta.participant_limit,
    participantCount: meta.participant_count,
    registrationOpen: meta.status === 'OPEN',
    drawReady: meta.status === 'DRAWN',
    drawVersion: meta.draw_version,
    createdAt: meta.created_at,
    participants: people.map((person) => {
      const base = {
        id: person.user_id,
        name: person.name,
        city: person.city,
        country: person.country,
        joinedAt: person.joined_at,
        exclusions: [] as string[],
        wishlist: [] as WishlistItem[],
        wishlistCount: Number(person.wishlist_count ?? person.wishlist?.length ?? 0),
        preferences: '',
        note: '',
      }
      if (person.user_id !== viewerId) return base
      return {
        ...base,
        email: person.email,
        exclusions: person.exclusions ?? [],
        wishlist: person.wishlist ?? [],
        preferences: person.preferences,
        note: person.note,
        ...(person.revealed_at ? { revealedAt: person.revealed_at } : {}),
      }
    }),
  }
}

async function getMeta(id: string, client: PoolClient | typeof pool = pool): Promise<ExchangeRow> {
  const result = await client.query(`${exchangeSelect} WHERE e.id = $1 GROUP BY e.id, owner.id`, [id])
  if (!result.rows[0]) fail(404, 'exchange_not_found', 'This exchange was not found.')
  return result.rows[0] as ExchangeRow
}

async function lockMeta(id: string, client: PoolClient) {
  const locked = await client.query('SELECT id FROM exchanges WHERE id=$1 FOR UPDATE', [id])
  if (!locked.rowCount) fail(404, 'exchange_not_found', 'This exchange was not found.')
  return getMeta(id, client)
}

async function getPeople(id: string, client: PoolClient | typeof pool = pool): Promise<ParticipantRow[]> {
  const result = await client.query(
    `SELECT p.user_id, u.name, u.email, p.city, p.country, p.joined_at, p.exclusions,
      p.wishlist, p.preferences, p.note, p.revealed_at,
      jsonb_array_length(p.wishlist)::integer AS wishlist_count
     FROM participants p JOIN users u ON u.id = p.user_id
     WHERE p.exchange_id = $1 ORDER BY p.joined_at, p.user_id`,
    [id],
  )
  return result.rows as ParticipantRow[]
}

export async function getExchange(id: string, viewerId: string, client: PoolClient | typeof pool = pool) {
  const [meta, people] = await Promise.all([getMeta(id, client), getPeople(id, client)])
  return exchangeJson(meta, people, viewerId)
}

export async function listExchanges(viewerId: string) {
  const result = await pool.query('SELECT exchange_id FROM participants WHERE user_id = $1 ORDER BY joined_at DESC', [viewerId])
  return Promise.all(result.rows.map((row) => getExchange(row.exchange_id, viewerId)))
}

export async function lookupInvitation(input: unknown) {
  const code = typeof input === 'string' ? input.trim().toUpperCase() : ''
  if (!/^[A-HJ-NP-Z2-9]{8}$/.test(code)) fail(404, 'invitation_not_found', 'We could not find that invitation code.')
  const result = await pool.query(
    `SELECT e.id, e.code, e.name, owner.name AS organizer_name, e.city, e.exchange_date,
      e.participant_limit, e.status, e.draw_version, count(p.user_id)::integer AS participant_count
     FROM exchanges e JOIN users owner ON owner.id = e.organizer_id
     LEFT JOIN participants p ON p.exchange_id = e.id
     WHERE e.code = $1 GROUP BY e.id, owner.id`,
    [code],
  )
  const row = result.rows[0]
  if (!row) fail(404, 'invitation_not_found', 'We could not find that invitation code.')
  return {
    id: row.id, code: row.code, name: row.name, organizerName: row.organizer_name, city: row.city,
    date: String(row.exchange_date).slice(0, 10), participantCount: row.participant_count,
    participantLimit: row.participant_limit, registrationOpen: row.status === 'OPEN', drawReady: row.status === 'DRAWN',
  }
}

export async function createExchange(userId: string, input: Input) {
  const values = eventInput(input)
  const id = randomUUID()
  for (let tries = 0; tries < 8; tries += 1) {
    const code = invitationCode()
    try {
      await inTransaction(async (client) => {
        await client.query(
          `INSERT INTO exchanges (id, code, name, organizer_id, budget_min, budget_max, currency,
            exchange_date, deadline, description, city, participant_limit)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [id, code, values.name, userId, values.budgetMin, values.budgetMax, values.currency, values.exchangeDate,
            values.deadline, values.description, values.city, values.participantLimit],
        )
        await client.query('INSERT INTO participants (exchange_id, user_id, city) VALUES ($1, $2, $3)', [id, userId, values.organizerCity])
      })
      return getExchange(id, userId)
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505' && tries < 7) continue
      throw error
    }
  }
  fail(500, 'create_failed', 'The exchange could not be created.')
}

export async function joinExchange(userId: string, codeInput: unknown, input: Input) {
  const code = typeof codeInput === 'string' ? codeInput.trim().toUpperCase() : ''
  const idResult = await pool.query('SELECT id FROM exchanges WHERE code = $1', [code])
  const id = idResult.rows[0]?.id
  if (!id) fail(404, 'invitation_not_found', 'We could not find that invitation code.')
  await inTransaction(async (client) => {
    const meta = await lockMeta(id, client)
    const existing = await client.query('SELECT 1 FROM participants WHERE exchange_id = $1 AND user_id = $2', [id, userId])
    if (existing.rowCount) return
    if (meta.status !== 'OPEN') fail(409, 'registration_closed', 'Registration for this exchange is closed.')
    if (meta.participant_count >= meta.participant_limit) fail(409, 'exchange_full', 'This exchange has reached its participant limit.')
    const city = string(input.city ?? '', 'City', 0, 100, true)
    const country = string(input.country ?? '', 'Country', 0, 100, true)
    await client.query('INSERT INTO participants (exchange_id, user_id, city, country) VALUES ($1, $2, $3, $4)', [id, userId, city, country])
  })
  return getExchange(id, userId)
}

export async function updateExchange(id: string, actorId: string, input: Input) {
  return inTransaction(async (client) => {
    const meta = await lockMeta(id, client)
    if (meta.organizer_id !== actorId) fail(403, 'organizer_required', 'Only the organizer can change exchange details.')
    if (meta.status === 'DRAWN') fail(409, 'draw_locked', 'Exchange settings cannot be changed after the draw.')
    const allowed = ['name','budgetMin','budgetMax','currency','date','deadline','description','city','participantLimit','registrationOpen']
    if (!allowed.some((key) => Object.hasOwn(input, key))) return getExchange(id, actorId, client)
    const candidate = eventInput({
      name: input.name ?? meta.name,
      budgetMin: input.budgetMin ?? Number(meta.budget_min),
      budgetMax: input.budgetMax ?? Number(meta.budget_max),
      currency: input.currency ?? meta.currency,
      date: input.date ?? String(meta.exchange_date).slice(0, 10),
      deadline: input.deadline ?? String(meta.deadline).slice(0, 10),
      description: input.description ?? meta.description,
      city: input.city ?? meta.city,
      participantLimit: input.participantLimit ?? meta.participant_limit,
      organizerCity: '',
    })
    if (candidate.participantLimit < meta.participant_count) fail(409, 'participant_limit_too_low', 'Participant limit cannot be lower than the current participant count.')
    const status = input.registrationOpen === undefined ? meta.status
      : input.registrationOpen === true ? 'OPEN'
        : input.registrationOpen === false ? 'CLOSED'
          : fail(400, 'invalid_input', 'Registration status must be boolean.')
    await client.query(
      `UPDATE exchanges SET name=$2,budget_min=$3,budget_max=$4,currency=$5,exchange_date=$6,
       deadline=$7,description=$8,city=$9,participant_limit=$10,status=$11 WHERE id=$1`,
      [id,candidate.name,candidate.budgetMin,candidate.budgetMax,candidate.currency,candidate.exchangeDate,
        candidate.deadline,candidate.description,candidate.city,candidate.participantLimit,status],
    )
    return getExchange(id, actorId, client)
  })
}

export async function updateMyDetails(id: string, userId: string, input: Input) {
  return inTransaction(async (client) => {
    const meta = await lockMeta(id, client)
    const participant = (await client.query('SELECT * FROM participants WHERE exchange_id=$1 AND user_id=$2 FOR UPDATE', [id, userId])).rows[0]
    if (!participant) fail(403, 'not_a_participant', 'Join this exchange to update your details.')
    const sets: string[] = []
    const values: unknown[] = [id, userId]
    const put = (column: string, value: unknown) => { values.push(value); sets.push(`${column}=$${values.length}`) }
    for (const field of ['city','country','preferences','note'] as const) {
      if (Object.hasOwn(input, field)) put(field, string(input[field], field, 0, field === 'city' || field === 'country' ? 100 : 1000, true))
    }
    if (Object.hasOwn(input, 'exclusions')) {
      if (meta.status === 'DRAWN') fail(409, 'draw_locked', 'Exclusions cannot be changed after the draw.')
      const raw = input.exclusions
      const people = await getPeople(id, client)
      if (!Array.isArray(raw) || raw.length > people.length || raw.some((entry) => typeof entry !== 'string')) fail(400, 'invalid_input', 'Exclusions must be participant IDs from this exchange.')
      const exclusions = [...new Set(raw as string[])]
      if (exclusions.includes(userId) || exclusions.some((target) => !people.some((person) => person.user_id === target))) fail(400, 'invalid_input', 'Exclusions must refer to other participants in this exchange.')
      put('exclusions', exclusions)
    }
    if (sets.length) await client.query(`UPDATE participants SET ${sets.join(', ')} WHERE exchange_id=$1 AND user_id=$2`, values)
    return getExchange(id, userId, client)
  })
}

export async function updateWishlist(id: string, userId: string, input: Input) {
  const items = input.items
  if (!Array.isArray(items) || items.length > 30) fail(400, 'invalid_input', 'A wishlist can contain up to 30 gift ideas.')
  const normalized: WishlistItem[] = items.map((raw) => {
    const item = object(raw)
    const idValue = string(item.id, 'Gift idea ID', 1, 80)
    const name = string(item.name, 'Gift idea', 1, 100)
    const url = string(item.url ?? '', 'Gift URL', 0, 2048, true)
    if (url) {
      try { const parsed = new URL(url); if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error() }
      catch { fail(400, 'invalid_input', 'Gift URLs must use http or https.') }
    }
    return { id: idValue, name, url, price: string(item.price ?? '', 'Estimated price', 0, 40, true), description: string(item.description ?? '', 'Gift description', 0, 400, true) }
  })
  if (new Set(normalized.map((item) => item.id)).size !== normalized.length) fail(400, 'invalid_input', 'Wishlist item IDs must be unique.')
  const result = await pool.query('UPDATE participants SET wishlist=$3::jsonb WHERE exchange_id=$1 AND user_id=$2 RETURNING exchange_id', [id, userId, JSON.stringify(normalized)])
  if (!result.rowCount) fail(403, 'not_a_participant', 'Join this exchange to update your wishlist.')
  return getExchange(id, userId)
}

export async function deleteExchange(id: string, actorId: string) {
  const result = await pool.query('DELETE FROM exchanges WHERE id=$1 AND organizer_id=$2 RETURNING id', [id, actorId])
  if (!result.rowCount) {
    const exists = await pool.query('SELECT 1 FROM exchanges WHERE id=$1', [id])
    if (!exists.rowCount) fail(404, 'exchange_not_found', 'This exchange was not found.')
    fail(403, 'organizer_required', 'Only the organizer can delete this exchange.')
  }
  return { deleted: true }
}

export async function runDraw(id: string, actorId: string) {
  return inTransaction(async (client) => {
    const meta = await lockMeta(id, client)
    if (meta.organizer_id !== actorId) fail(403, 'organizer_required', 'Only the organizer can run the draw.')
    if (meta.status === 'DRAWN') fail(409, 'draw_already_complete', 'The Secret Santa draw has already been completed.')
    if (meta.status !== 'CLOSED') fail(409, 'registration_open', 'Close registration before running the draw.')
    const people = await getPeople(id, client)
    if (people.length < 2) fail(409, 'too_few_participants', 'At least two participants are required.')
    const assignments = generateAssignments(people.map((person) => ({ id: person.user_id, exclusions: person.exclusions ?? [] })))
    if (!assignments) fail(409, 'no_valid_draw', 'No valid draw fits these exclusions. Ask participants to adjust their exclusions and try again.')
    for (const [giverId, recipientId] of Object.entries(assignments)) {
      await client.query('INSERT INTO assignments (exchange_id,giver_id,recipient_id,draw_version) VALUES ($1,$2,$3,1)', [id,giverId,recipientId])
    }
    await client.query("UPDATE exchanges SET status='DRAWN', draw_version=1 WHERE id=$1", [id])
    return { drawReady: true, drawVersion: 1 }
  })
}

export async function assignmentStatus(id: string, userId: string) {
  const participant = await pool.query('SELECT 1 FROM participants WHERE exchange_id=$1 AND user_id=$2', [id,userId])
  if (!participant.rowCount) fail(403, 'not_a_participant', 'Join this exchange to view your assignment.')
  const result = await pool.query('SELECT draw_version, revealed_at FROM assignments WHERE exchange_id=$1 AND giver_id=$2', [id,userId])
  const assignment = result.rows[0]
  if (!assignment) return { drawReady: false, revealed: false }
  if (!assignment.revealed_at) return { drawReady: true, revealed: false, drawVersion: assignment.draw_version }
  return revealAssignment(id, userId)
}

export async function revealAssignment(id: string, userId: string) {
  return inTransaction(async (client) => {
    const meta = await lockMeta(id, client)
    const result = await client.query(
      `SELECT a.recipient_id,a.draw_version,a.revealed_at,u.name,u.email,p.city,p.country,p.wishlist,p.preferences,p.note
       FROM assignments a JOIN users u ON u.id=a.recipient_id
       JOIN participants p ON p.exchange_id=a.exchange_id AND p.user_id=a.recipient_id
       WHERE a.exchange_id=$1 AND a.giver_id=$2 FOR UPDATE OF a`,
      [id,userId],
    )
    const assignment = result.rows[0]
    if (meta.status !== 'DRAWN' || !assignment) fail(409, 'assignment_unavailable', 'Your assignment is not ready yet.')
    if (!assignment.revealed_at) {
      await client.query('UPDATE assignments SET revealed_at=now() WHERE exchange_id=$1 AND giver_id=$2', [id,userId])
      await client.query('UPDATE participants SET revealed_at=now() WHERE exchange_id=$1 AND user_id=$2', [id,userId])
    }
    return {
      drawReady: true, revealed: true, drawVersion: assignment.draw_version,
      recipient: {
        id: assignment.recipient_id, name: assignment.name, email: assignment.email, city: assignment.city,
        country: assignment.country, wishlist: assignment.wishlist ?? [], preferences: assignment.preferences, note: assignment.note,
      },
    }
  })
}

async function removeParticipant(id: string, actorId: string, targetId: string, allowSelf = false) {
  return inTransaction(async (client) => {
    const meta = await lockMeta(id, client)
    const organizerAction = meta.organizer_id === actorId
    if (!organizerAction && !(allowSelf && actorId === targetId)) fail(403, 'organizer_required', 'Only the organizer can remove another participant.')
    if (targetId === meta.organizer_id) fail(409, 'cannot_remove_organizer', 'The organizer cannot leave or be removed from this exchange.')
    const people = await getPeople(id, client)
    if (!people.some((person) => person.user_id === targetId)) fail(404, 'participant_not_found', 'That participant is not in this exchange.')
    if (allowSelf && meta.status === 'DRAWN') fail(409, 'draw_locked', 'Ask the organizer to handle a late dropout after the draw.')
    let nextAssignments: Record<string, string> | null = null
    const fixed: Record<string, string> = {}
    const assignments = meta.status === 'DRAWN'
      ? (await client.query('SELECT * FROM assignments WHERE exchange_id=$1 FOR UPDATE', [id])).rows
      : []
    if (meta.status === 'DRAWN') {
      if (assignments.length !== people.length) fail(409, 'assignment_missing', 'The draw data is incomplete. No participants were removed.')
      for (const assignment of assignments) {
        if (assignment.giver_id !== targetId && assignment.revealed_at) {
          if (assignment.recipient_id === targetId) fail(409, 'dropout_already_revealed', 'This participant has already been revealed as someone’s recipient. No changes were made.')
          fixed[assignment.giver_id] = assignment.recipient_id
        }
      }
      const remaining: MatchParticipant[] = people.filter((person) => person.user_id !== targetId).map((person) => ({
        id: person.user_id, exclusions: (person.exclusions ?? []).filter((entry: string) => entry !== targetId),
      }))
      nextAssignments = generateAssignments(remaining, fixed)
      if (!nextAssignments) fail(409, 'no_safe_rematch', 'No valid rematch preserves everyone who has already revealed. No changes were made.')
    }
    await client.query('DELETE FROM participants WHERE exchange_id=$1 AND user_id=$2', [id,targetId])
    if (meta.status === 'DRAWN') {
      await client.query('DELETE FROM assignments WHERE exchange_id=$1', [id])
      const nextVersion = (meta.draw_version ?? 1) + 1
      for (const [giverId, recipientId] of Object.entries(nextAssignments ?? {})) {
        const wasRevealed = Object.hasOwn(fixed, giverId)
        const revealedAt = wasRevealed ? assignments.find((assignment: { giver_id: string }) => assignment.giver_id === giverId)?.revealed_at : null
        await client.query('INSERT INTO assignments (exchange_id,giver_id,recipient_id,draw_version,revealed_at) VALUES ($1,$2,$3,$4,$5)', [id,giverId,recipientId,nextVersion,revealedAt])
      }
      await client.query('UPDATE exchanges SET draw_version=$2 WHERE id=$1', [id,nextVersion])
    }
    await client.query('UPDATE participants SET exclusions=array_remove(exclusions,$2::uuid) WHERE exchange_id=$1', [id,targetId])
    return { removed: true, rematched: meta.status === 'DRAWN', drawVersion: meta.status === 'DRAWN' ? (meta.draw_version ?? 1) + 1 : null }
  })
}

export async function leaveExchange(id: string, userId: string) {
  await removeParticipant(id,userId,userId,true)
  return { left: true }
}

export async function removeExchangeParticipant(id: string, actorId: string, targetId: string) {
  return removeParticipant(id,actorId,targetId)
}

export async function updateProfileName(userId: string, nameInput: unknown) {
  const name = string(nameInput, 'Display name', 2, 60)
  const result = await pool.query('UPDATE users SET name=$2 WHERE id=$1 RETURNING id,name,email', [userId,name])
  if (!result.rowCount) fail(404, 'user_not_found', 'This account was not found.')
  return { id: result.rows[0].id, name: result.rows[0].name }
<<<<<<< HEAD
}

export async function participantProfile(userId: string) {
  const result = await pool.query('SELECT id,name,email FROM users WHERE id=$1', [userId])
  const user = result.rows[0]
  if (!user) throw new ApiError(401, 'not_authenticated', 'Sign in to continue.')
  return { id: user.id, name: user.name, email: user.email, city: '', country: '', provider: 'email' }
=======
>>>>>>> 091faa7b914e6a30230e6117b2370cdff92f8e27
}

export async function participantProfile(userId: string) {
  const result = await pool.query('SELECT id,name,email FROM users WHERE id=$1', [userId])
  const user = result.rows[0]
  if (!user) throw new ApiError(401, 'not_authenticated', 'Sign in to continue.')
  return { id: user.id, name: user.name, email: user.email, city: '', country: '', provider: 'email' }
}

