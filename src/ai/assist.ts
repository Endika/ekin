import type { Exercise, Workout, WorkoutItem } from '../domain/types'
import { GeminiError, type GeminiClient, type GeminiFailure } from './gemini'

export type AssistRequest =
  | { kind: 'swap'; itemIndex: number; reason?: string }
  | { kind: 'adjust'; direction: 'easier' | 'harder' }

export type AssistError = GeminiFailure | 'bad_json' | 'invalid'

export type AssistResult =
  { ok: true; workout: Workout } | { ok: false; error: AssistError }

const reasonOf = (req: { reason?: string }) =>
  req.reason ? ` Reason: ${req.reason}.` : ''

const isTimed = (w: Workout) => w.mode === 'timed'

function poolFor(catalog: Exercise[], workout: Workout): string {
  // A 'full' workout can use any zone; no exercise is itself tagged 'full'.
  return catalog
    .filter((e) => workout.zone === 'full' || e.zone === workout.zone)
    .map((e) => `${e.id}: ${e.name} [${e.zone}, ${e.level}]`)
    .join('\n')
}

export function buildPrompt(
  catalog: Exercise[],
  workout: Workout,
  req: AssistRequest,
): string {
  return isTimed(workout)
    ? buildTimedPrompt(catalog, workout, req)
    : buildRepPrompt(catalog, workout, req)
}

function buildRepPrompt(
  catalog: Exercise[],
  workout: Workout,
  req: AssistRequest,
): string {
  const instruction =
    req.kind === 'swap'
      ? `Replace the exercise at index ${req.itemIndex} with a different exercise from the catalog (same zone when possible). Keep the other items unchanged.${reasonOf(req)}`
      : `Make the whole workout ${req.direction} by adjusting sets, reps and rest. Keep the same exercises.`

  return [
    'You are a bodyweight-fitness assistant.',
    'Return ONLY a JSON object of the form {"items":[{"exerciseId","sets","reps","restSeconds"}]}.',
    'Every exerciseId MUST come from the catalog below. No prose, no markdown.',
    '',
    'Catalog (id: name [zone, level]):',
    poolFor(catalog, workout),
    '',
    `Current items: ${JSON.stringify(workout.items)}`,
    '',
    `Task: ${instruction}`,
  ].join('\n')
}

function buildTimedPrompt(
  catalog: Exercise[],
  workout: Workout,
  req: AssistRequest,
): string {
  const items = JSON.stringify(
    workout.items.map((it) => ({
      exerciseId: it.exerciseId,
      workSeconds: it.workSeconds,
      restSeconds: it.restSeconds,
    })),
  )
  const instruction =
    req.kind === 'swap'
      ? `Replace the exercise at index ${req.itemIndex} with a different exercise from the catalog (same zone when possible), keeping its workSeconds and restSeconds. Keep the other items and the rounds unchanged.${reasonOf(req)}`
      : `Make the whole circuit ${req.direction}: ${
          req.direction === 'harder'
            ? 'increase workSeconds and/or rounds and shorten restSeconds'
            : 'decrease workSeconds and/or rounds and lengthen restSeconds'
        }. Keep the same exercises.`

  return [
    'You are a bodyweight-fitness assistant.',
    'This is a TIMED HIIT circuit measured in seconds — there are no reps.',
    'Return ONLY a JSON object of the form {"rounds":<int>,"items":[{"exerciseId","workSeconds","restSeconds"}]}.',
    'workSeconds is the work interval (>=5), restSeconds the rest (>=0), rounds how many times the whole list repeats (>=1).',
    'Every exerciseId MUST come from the catalog below. No prose, no markdown.',
    '',
    'Catalog (id: name [zone, level]):',
    poolFor(catalog, workout),
    '',
    `Current rounds: ${workout.rounds ?? 1}`,
    `Current items: ${items}`,
    '',
    `Task: ${instruction}`,
  ].join('\n')
}

function isRecord(v: unknown): v is Record<string, unknown> {
  // Stryker disable next-line ConditionalExpression: a primitive passed as a record only yields undefined properties, rejected downstream
  return typeof v === 'object' && v !== null
}

/** Pulls the JSON payload out of a model reply, tolerating ``` fences. */
function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  return JSON.parse(fenced ? fenced[1] : text)
}

function toInt(v: unknown): number {
  return Math.round(Number(v))
}

const atLeast = (n: number, min: number) => Number.isFinite(n) && n >= min

function listOf(parsed: unknown): unknown[] | null {
  const list = Array.isArray(parsed)
    ? parsed
    : isRecord(parsed) && Array.isArray(parsed.items)
      ? parsed.items
      : null
  return list?.length ? list : null
}

/** Every entry parsed, or null as soon as one is not acceptable. */
function parseAll<T>(
  list: unknown[],
  parse: (raw: unknown) => T | null,
): T[] | null {
  const out: T[] = []
  for (const raw of list) {
    const item = parse(raw)
    if (!item) return null
    out.push(item)
  }
  return out
}

function repItem(raw: unknown, ids: Set<unknown>): WorkoutItem | null {
  if (!isRecord(raw) || !ids.has(raw.exerciseId)) return null
  const sets = toInt(raw.sets)
  const reps = toInt(raw.reps)
  const restSeconds = toInt(raw.restSeconds)
  if (!atLeast(sets, 1) || !atLeast(reps, 1) || !atLeast(restSeconds, 0))
    return null
  return { exerciseId: raw.exerciseId as string, sets, reps, restSeconds }
}

function timedItem(raw: unknown, ids: Set<unknown>): WorkoutItem | null {
  if (!isRecord(raw) || !ids.has(raw.exerciseId)) return null
  const workSeconds = toInt(raw.workSeconds)
  const restSeconds = toInt(raw.restSeconds)
  if (!atLeast(workSeconds, 5) || !atLeast(restSeconds, 0)) return null
  return {
    exerciseId: raw.exerciseId as string,
    sets: 0,
    reps: 0,
    workSeconds,
    restSeconds,
  }
}

function validateItems(
  parsed: unknown,
  ids: Set<unknown>,
): WorkoutItem[] | null {
  const list = listOf(parsed)
  return list && parseAll(list, (raw) => repItem(raw, ids))
}

/** Validates a timed-circuit reply: rounds + per-item work/rest in seconds. */
function validateTimed(
  parsed: unknown,
  ids: Set<unknown>,
): { rounds: number; items: WorkoutItem[] } | null {
  const list = listOf(parsed)
  const items = list && parseAll(list, (raw) => timedItem(raw, ids))
  if (!items) return null
  const roundsRaw = isRecord(parsed) ? toInt(parsed.rounds) : NaN
  return {
    rounds: Number.isFinite(roundsRaw) ? Math.max(1, roundsRaw) : 1,
    items,
  }
}

/**
 * Asks the model to transform the workout, then validates the reply against the
 * catalog. Any failure (network, bad JSON, unknown id, bad numbers) returns
 * { ok: false }; the caller keeps the original workout untouched.
 */
export async function requestAssist(
  client: GeminiClient,
  catalog: Exercise[],
  workout: Workout,
  req: AssistRequest,
): Promise<AssistResult> {
  let text: string
  try {
    text = await client.generate(buildPrompt(catalog, workout, req))
  } catch (e) {
    return {
      ok: false,
      error: e instanceof GeminiError ? e.reason : 'request_failed',
    }
  }

  let parsed: unknown
  try {
    parsed = extractJson(text)
  } catch {
    return { ok: false, error: 'bad_json' }
  }

  const ids = new Set(catalog.map((e) => e.id))

  if (isTimed(workout)) {
    const res = validateTimed(parsed, ids)
    if (!res) return { ok: false, error: 'invalid' }
    return {
      ok: true,
      workout: { ...workout, rounds: res.rounds, items: res.items },
    }
  }

  const items = validateItems(parsed, ids)
  if (!items) return { ok: false, error: 'invalid' }

  return { ok: true, workout: { ...workout, items } }
}
