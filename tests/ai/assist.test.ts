import { describe, it, expect } from 'vitest'
import { buildPrompt, requestAssist } from '../../src/ai/assist'
import { GeminiError, type GeminiClient } from '../../src/ai/gemini'
import type { Exercise, Level, Workout, Zone } from '../../src/domain/types'

const ex = (id: string, zone: Zone, level: Level = 'beginner'): Exercise => ({
  id,
  name: id.toUpperCase(),
  zone,
  level,
  category: 'strength',
  primaryMuscles: [],
  instructions: [],
  images: [],
})

const catalog: Exercise[] = [
  ex('a', 'legs'),
  ex('b', 'legs'),
  ex('c', 'core', 'expert'),
]

const workout: Workout = {
  id: 'w',
  name: 'W',
  zone: 'legs',
  createdAt: 1,
  items: [{ exerciseId: 'a', sets: 3, reps: 10, restSeconds: 30 }],
}

// in-memory fake — never touches the network
const fake = (reply: string | (() => Promise<string>)): GeminiClient => ({
  generate: typeof reply === 'string' ? () => Promise.resolve(reply) : reply,
})

describe('requestAssist', () => {
  it('applies a valid swap to an editable workout', async () => {
    const client = fake(
      '{"items":[{"exerciseId":"b","sets":3,"reps":10,"restSeconds":30}]}',
    )
    const res = await requestAssist(client, catalog, workout, {
      kind: 'swap',
      itemIndex: 0,
    })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.workout.items[0].exerciseId).toBe('b')
      expect(res.workout.id).toBe('w') // same workout, new items
    }
  })

  it('applies a valid difficulty adjustment', async () => {
    const client = fake(
      '{"items":[{"exerciseId":"a","sets":2,"reps":6,"restSeconds":45}]}',
    )
    const res = await requestAssist(client, catalog, workout, {
      kind: 'adjust',
      direction: 'easier',
    })
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.workout.items[0].reps).toBe(6)
  })

  const bare =
    '{"items":[{"exerciseId":"b","sets":3,"reps":12,"restSeconds":20}]}'
  it.each([
    ['a plain reply', bare],
    ['a ```json fence', '```json\n' + bare + '\n```'],
    ['a fence without a language', '```\n' + bare + '\n```'],
    ['a fence glued to the JSON', '```json' + bare + '```'],
    [
      'an upper-case fence with prose around it',
      'Sure!\n```JSON\n' + bare + '\n```\nDone.',
    ],
  ])('reads the JSON out of %s', async (_label, reply) => {
    const res = await requestAssist(fake(reply), catalog, workout, {
      kind: 'swap',
      itemIndex: 0,
    })
    expect(res).toEqual({
      ok: true,
      workout: {
        ...workout,
        items: [{ exerciseId: 'b', sets: 3, reps: 12, restSeconds: 20 }],
      },
    })
  })

  it('rejects malformed JSON without throwing', async () => {
    const res = await requestAssist(
      fake('sorry, here you go!'),
      catalog,
      workout,
      {
        kind: 'adjust',
        direction: 'harder',
      },
    )
    expect(res).toEqual({ ok: false, error: 'bad_json' })
  })

  it('returns ok:false when the client throws, never propagating', async () => {
    const client = fake(() => Promise.reject(new Error('network down')))
    const res = await requestAssist(client, catalog, workout, {
      kind: 'swap',
      itemIndex: 0,
    })
    expect(res).toEqual({ ok: false, error: 'request_failed' })
  })

  it('passes a Gemini failure reason through so the UI can explain it', async () => {
    const client = fake(() =>
      Promise.reject(new GeminiError('billing_disabled')),
    )
    const res = await requestAssist(client, catalog, workout, {
      kind: 'adjust',
      direction: 'harder',
    })
    expect(res).toEqual({ ok: false, error: 'billing_disabled' })
  })
})

const timedWorkout: Workout = {
  id: 't',
  name: 'T',
  zone: 'legs',
  mode: 'timed',
  rounds: 3,
  createdAt: 1,
  items: [
    { exerciseId: 'a', sets: 0, reps: 0, workSeconds: 40, restSeconds: 20 },
  ],
}

describe('requestAssist — timed circuits', () => {
  it('applies a timed swap keeping the seconds format', async () => {
    const client = fake(
      '{"rounds":3,"items":[{"exerciseId":"b","workSeconds":40,"restSeconds":20}]}',
    )
    const res = await requestAssist(client, catalog, timedWorkout, {
      kind: 'swap',
      itemIndex: 0,
    })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.workout.mode).toBe('timed')
      expect(res.workout.items[0]).toMatchObject({
        exerciseId: 'b',
        workSeconds: 40,
        restSeconds: 20,
      })
    }
  })

  it('applies a timed difficulty adjustment (rounds + intervals)', async () => {
    const client = fake(
      '{"rounds":5,"items":[{"exerciseId":"a","workSeconds":50,"restSeconds":10}]}',
    )
    const res = await requestAssist(client, catalog, timedWorkout, {
      kind: 'adjust',
      direction: 'harder',
    })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.workout.rounds).toBe(5)
      expect(res.workout.items[0].workSeconds).toBe(50)
    }
  })
})

/** A JSON object from raw JSON fragments; a field set to `undefined` is left out. */
const json = (fields: Record<string, string | undefined>) =>
  `{${Object.entries(fields)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `"${k}":${v}`)
    .join(',')}}`

const repItem = (over: Record<string, string | undefined> = {}) =>
  json({
    exerciseId: '"a"',
    sets: '3',
    reps: '10',
    restSeconds: '30',
    ...over,
  })

const timedItem = (over: Record<string, string | undefined> = {}) =>
  json({ exerciseId: '"a"', workSeconds: '40', restSeconds: '20', ...over })

const swap = { kind: 'swap', itemIndex: 0 } as const

const INVALID = { ok: false, error: 'invalid' }

describe('reply validation — rep workouts', () => {
  const rows: [string, string, boolean][] = [
    ['a well-formed item', repItem(), true],
    ['sets rounded to an integer', repItem({ sets: '2.6' }), true],
    ['one set', repItem({ sets: '1' }), true],
    ['one rep', repItem({ reps: '1' }), true],
    ['no rest', repItem({ restSeconds: '0' }), true],
    ['zero sets', repItem({ sets: '0' }), false],
    ['zero reps', repItem({ reps: '0' }), false],
    ['negative rest', repItem({ restSeconds: '-1' }), false],
    ['non-numeric sets', repItem({ sets: '"many"' }), false],
    ['non-numeric reps', repItem({ reps: '"many"' }), false],
    ['non-numeric rest', repItem({ restSeconds: '"long"' }), false],
    ['infinite sets', repItem({ sets: '1e999' }), false],
    ['infinite reps', repItem({ reps: '1e999' }), false],
    ['infinite rest', repItem({ restSeconds: '1e999' }), false],
    ['missing sets', repItem({ sets: undefined }), false],
    ['an id outside the catalog', repItem({ exerciseId: '"ghost"' }), false],
  ]
  it('accepts exactly the items with sane numbers and a catalog id', async () => {
    for (const [label, item, ok] of rows) {
      const res = await requestAssist(
        fake(`{"items":[${item}]}`),
        catalog,
        workout,
        swap,
      )
      expect(res.ok, label).toBe(ok)
      if (!ok) expect(res, label).toEqual(INVALID)
    }
  })

  const shapes: [string, string][] = [
    ['an empty list', '{"items":[]}'],
    ['an empty array', '[]'],
    ['items that are not a list', '{"items":"a"}'],
    ['an object without items', '{}'],
    ['null', 'null'],
    ['a number', '5'],
    ['a null entry', '{"items":[null]}'],
    ['a primitive entry', '{"items":[5]}'],
    ['one bad entry among good ones', `{"items":[${repItem()},{}]}`],
  ]
  it('rejects replies that are not a non-empty list of items', async () => {
    for (const [label, reply] of shapes) {
      const res = await requestAssist(fake(reply), catalog, workout, swap)
      expect(res, label).toEqual(INVALID)
    }
  })

  it('accepts a bare array of items', async () => {
    const res = await requestAssist(
      fake(`[${repItem()},${repItem({ exerciseId: '"b"' })}]`),
      catalog,
      workout,
      swap,
    )
    expect(res.ok && res.workout.items.map((i) => i.exerciseId)).toEqual([
      'a',
      'b',
    ])
  })
})

describe('reply validation — timed circuits', () => {
  const rows: [string, string, boolean][] = [
    ['a well-formed item', timedItem(), true],
    ['the shortest work interval', timedItem({ workSeconds: '5' }), true],
    ['no rest', timedItem({ restSeconds: '0' }), true],
    ['a too-short work interval', timedItem({ workSeconds: '4' }), false],
    ['negative rest', timedItem({ restSeconds: '-1' }), false],
    ['non-numeric work', timedItem({ workSeconds: '"long"' }), false],
    ['non-numeric rest', timedItem({ restSeconds: '"long"' }), false],
    ['infinite work', timedItem({ workSeconds: '1e999' }), false],
    ['infinite rest', timedItem({ restSeconds: '1e999' }), false],
    ['missing work', timedItem({ workSeconds: undefined }), false],
    ['an id outside the catalog', timedItem({ exerciseId: '"ghost"' }), false],
  ]
  it('accepts exactly the items with sane seconds and a catalog id', async () => {
    for (const [label, item, ok] of rows) {
      const res = await requestAssist(
        fake(`{"rounds":3,"items":[${item}]}`),
        catalog,
        timedWorkout,
        swap,
      )
      expect(res.ok, label).toBe(ok)
      if (!ok) expect(res, label).toEqual(INVALID)
    }
  })

  const rounds: [string, string | undefined, number][] = [
    ['kept', '5', 5],
    ['rounded', '2.6', 3],
    ['at least one', '0', 1],
    ['negative falls to one', '-4', 1],
    ['non-numeric falls to one', '"lots"', 1],
    ['infinite falls to one', '1e999', 1],
    ['missing falls to one', undefined, 1],
  ]
  it('keeps sane rounds and falls back to one otherwise', async () => {
    for (const [label, raw, expected] of rounds) {
      const reply = json({ rounds: raw, items: `[${timedItem()}]` })
      const res = await requestAssist(fake(reply), catalog, timedWorkout, swap)
      expect(res.ok && res.workout.rounds, label).toBe(expected)
    }
  })

  it('accepts a bare array of items, as a single round', async () => {
    const res = await requestAssist(
      fake(`[${timedItem()}]`),
      catalog,
      timedWorkout,
      swap,
    )
    expect(res.ok && res.workout.rounds).toBe(1)
  })
})

describe('buildPrompt', () => {
  it('describes a rep swap, restricted to the workout zone', () => {
    expect(
      buildPrompt(catalog, workout, { ...swap, reason: 'bad knees' }),
    ).toBe(
      [
        'You are a bodyweight-fitness assistant.',
        'Return ONLY a JSON object of the form {"items":[{"exerciseId","sets","reps","restSeconds"}]}.',
        'Every exerciseId MUST come from the catalog below. No prose, no markdown.',
        '',
        'Catalog (id: name [zone, level]):',
        'a: A [legs, beginner]',
        'b: B [legs, beginner]',
        '',
        'Current items: [{"exerciseId":"a","sets":3,"reps":10,"restSeconds":30}]',
        '',
        'Task: Replace the exercise at index 0 with a different exercise from the catalog (same zone when possible). Keep the other items unchanged. Reason: bad knees.',
      ].join('\n'),
    )
  })

  it('describes a timed swap over the whole catalog for a full-body circuit', () => {
    const circuit: Workout = {
      ...timedWorkout,
      zone: 'full',
      items: [
        {
          exerciseId: 'a',
          sets: 0,
          reps: 0,
          workSeconds: 40,
          restSeconds: 20,
        },
      ],
    }
    expect(
      buildPrompt(catalog, circuit, { ...swap, reason: 'bad knees' }),
    ).toBe(
      [
        'You are a bodyweight-fitness assistant.',
        'This is a TIMED HIIT circuit measured in seconds — there are no reps.',
        'Return ONLY a JSON object of the form {"rounds":<int>,"items":[{"exerciseId","workSeconds","restSeconds"}]}.',
        'workSeconds is the work interval (>=5), restSeconds the rest (>=0), rounds how many times the whole list repeats (>=1).',
        'Every exerciseId MUST come from the catalog below. No prose, no markdown.',
        '',
        'Catalog (id: name [zone, level]):',
        'a: A [legs, beginner]',
        'b: B [legs, beginner]',
        'c: C [core, expert]',
        '',
        'Current rounds: 3',
        'Current items: [{"exerciseId":"a","workSeconds":40,"restSeconds":20}]',
        '',
        'Task: Replace the exercise at index 0 with a different exercise from the catalog (same zone when possible), keeping its workSeconds and restSeconds. Keep the other items and the rounds unchanged. Reason: bad knees.',
      ].join('\n'),
    )
  })

  const tasks: [string, Workout, Parameters<typeof buildPrompt>[2], string][] =
    [
      [
        'rep swap without a reason',
        workout,
        { kind: 'swap', itemIndex: 2 },
        'Replace the exercise at index 2 with a different exercise from the catalog (same zone when possible). Keep the other items unchanged.',
      ],
      [
        'rep adjustment',
        workout,
        { kind: 'adjust', direction: 'easier' },
        'Make the whole workout easier by adjusting sets, reps and rest. Keep the same exercises.',
      ],
      [
        'timed swap without a reason',
        timedWorkout,
        { kind: 'swap', itemIndex: 1 },
        'Replace the exercise at index 1 with a different exercise from the catalog (same zone when possible), keeping its workSeconds and restSeconds. Keep the other items and the rounds unchanged.',
      ],
      [
        'harder circuit',
        timedWorkout,
        { kind: 'adjust', direction: 'harder' },
        'Make the whole circuit harder: increase workSeconds and/or rounds and shorten restSeconds. Keep the same exercises.',
      ],
      [
        'easier circuit',
        timedWorkout,
        { kind: 'adjust', direction: 'easier' },
        'Make the whole circuit easier: decrease workSeconds and/or rounds and lengthen restSeconds. Keep the same exercises.',
      ],
    ]
  it('ends with the task for each kind of request', () => {
    for (const [label, w, req, task] of tasks) {
      const lines = buildPrompt(catalog, w, req).split('\n')
      expect(lines.at(-1), label).toBe(`Task: ${task}`)
    }
  })
})
