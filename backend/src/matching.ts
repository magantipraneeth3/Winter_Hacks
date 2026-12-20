import { randomInt } from 'node:crypto'

export type MatchParticipant = {
  id: string
  exclusions: string[]
}

function shuffle<T>(input: readonly T[]): T[] {
  const output = [...input]
  for (let index = output.length - 1; index > 0; index -= 1) {
    const swap = randomInt(index + 1)
    ;[output[index], output[swap]] = [output[swap], output[index]]
  }
  return output
}

/**
 * Find a complete Secret Santa matching. Fixed assignments are already known
 * to their givers and are kept exactly as they are during a late dropout.
 */
export function generateAssignments(
  participants: MatchParticipant[],
  fixedAssignments: Record<string, string> = {},
): Record<string, string> | null {
  const ids = participants.map(({ id }) => id)
  if (ids.length < 2 || new Set(ids).size !== ids.length) return null

  const idSet = new Set(ids)
  const exclusionMap = new Map(participants.map(({ id, exclusions }) => [
    id,
    new Set([id, ...exclusions]),
  ]))
  const fixedGivers = Object.keys(fixedAssignments)
  const fixedRecipients = Object.values(fixedAssignments)
  if (new Set(fixedRecipients).size !== fixedRecipients.length) return null

  for (const [giver, recipient] of Object.entries(fixedAssignments)) {
    if (!idSet.has(giver) || !idSet.has(recipient) || exclusionMap.get(giver)?.has(recipient)) {
      return null
    }
  }

  const assignments: Record<string, string> = { ...fixedAssignments }
  const takenRecipients = new Set(fixedRecipients)
  const remainingGivers = ids.filter((id) => !Object.hasOwn(fixedAssignments, id))
  const remainingRecipients = ids.filter((id) => !takenRecipients.has(id))
  if (remainingGivers.length !== remainingRecipients.length) return null

  const options = new Map<string, string[]>()
  for (const giver of remainingGivers) {
    options.set(giver, shuffle(remainingRecipients.filter(
      (recipient) => !exclusionMap.get(giver)?.has(recipient),
    )))
  }

  const order = shuffle(remainingGivers).sort(
    (left, right) => (options.get(left)?.length ?? 0) - (options.get(right)?.length ?? 0),
  )
  const recipientToGiver = new Map<string, string>()

  const assign = (giver: string, visited: Set<string>): boolean => {
    for (const recipient of options.get(giver) ?? []) {
      if (visited.has(recipient)) continue
      visited.add(recipient)
      const previousGiver = recipientToGiver.get(recipient)
      if (!previousGiver || assign(previousGiver, visited)) {
        recipientToGiver.set(recipient, giver)
        return true
      }
    }
    return false
  }

  for (const giver of order) {
    if (!assign(giver, new Set())) return null
  }

  for (const [recipient, giver] of recipientToGiver) assignments[giver] = recipient
  return Object.keys(assignments).length === ids.length ? assignments : null
}
