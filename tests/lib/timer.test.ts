import { describe, it, expect } from 'vitest'
import { initSession, tick, advance } from '../../src/lib/timer'
import type { Workout } from '../../src/domain/types'

const workout: Workout = {
  id: 'w',
  name: 'W',
  zone: 'core',
  createdAt: 1,
  items: [
    { exerciseId: 'a', sets: 2, reps: 10, restSeconds: 5 },
    { exerciseId: 'b', sets: 1, reps: 8, restSeconds: 5 },
  ],
}

describe('session timer', () => {
  it('finishes after the last set of the last item', () => {
    let s = initSession(workout)
    s = advance(advance(advance(s))) // through item 0
    s = advance(s) // last set of item 1
    expect(s.phase).toBe('done')
  })

  it('tick counts down rest and auto-advances at zero', () => {
    let s = initSession(workout)
    s = advance(s) // -> rest, restSeconds 5
    expect(s.remaining).toBe(5)
    for (let i = 0; i < 5; i++) s = tick(s)
    expect(s.phase).toBe('work')
    expect(s.setIndex).toBe(1)
  })
})

const timed: Workout = {
  id: 't',
  name: 'T',
  zone: 'full',
  mode: 'timed',
  rounds: 2,
  createdAt: 1,
  items: [
    { exerciseId: 'a', sets: 0, reps: 0, restSeconds: 3, workSeconds: 4 },
    { exerciseId: 'b', sets: 0, reps: 0, restSeconds: 3, workSeconds: 4 },
  ],
}

describe('timed circuit timer', () => {
  it('counts down warm-up and cool-down items even in rep mode', () => {
    const session: Workout = {
      id: 'w',
      name: 'w',
      zone: 'legs',
      createdAt: 0,
      items: [
        {
          exerciseId: 'warm',
          sets: 1,
          reps: 0,
          restSeconds: 0,
          workSeconds: 30,
          block: 'warmup',
        },
        {
          exerciseId: 'main',
          sets: 1,
          reps: 10,
          restSeconds: 0,
          block: 'main',
        },
        {
          exerciseId: 'cool',
          sets: 1,
          reps: 0,
          restSeconds: 0,
          workSeconds: 30,
          block: 'cooldown',
        },
      ],
    }
    let s = initSession(session)
    expect(s.remaining).toBe(30) // the warm-up counts itself down
    expect(tick(s).remaining).toBe(29)

    s = advance(s) // -> main block
    expect(s).toMatchObject({ itemIndex: 1, phase: 'work', remaining: 0 })
    expect(tick(s).remaining).toBe(0) // rep work is manual, it does not tick

    s = advance(s) // -> cool-down
    expect(s).toMatchObject({ itemIndex: 2, phase: 'work', remaining: 30 })
    expect(tick(s).remaining).toBe(29)
  })
})

const timedWithPrep: Workout = {
  id: 'tp',
  name: 'TP',
  zone: 'full',
  mode: 'timed',
  rounds: 2,
  createdAt: 1,
  items: [
    {
      exerciseId: 'warm',
      sets: 0,
      reps: 0,
      restSeconds: 0,
      workSeconds: 20,
      block: 'warmup',
    },
    {
      exerciseId: 'a',
      sets: 0,
      reps: 0,
      restSeconds: 3,
      workSeconds: 4,
      block: 'main',
    },
    {
      exerciseId: 'b',
      sets: 0,
      reps: 0,
      restSeconds: 3,
      workSeconds: 4,
      block: 'main',
    },
    {
      exerciseId: 'cool',
      sets: 0,
      reps: 0,
      restSeconds: 0,
      workSeconds: 20,
      block: 'cooldown',
    },
  ],
}

/** Every state an `advance`-only walk visits, from the initial one to 'done'. */
const walk = (w: Workout) => {
  const states = [initSession(w)]
  while (states[states.length - 1].phase !== 'done' && states.length < 100)
    states.push(advance(states[states.length - 1]))
  return states.map((s) => ({
    id: w.items[s.itemIndex]?.exerciseId,
    phase: s.phase,
    round: s.roundIndex,
    left: s.remaining,
  }))
}

describe('timed circuit with warm-up and cool-down', () => {
  it('rounds over the main block only, prep items playing once', () => {
    expect(walk(timedWithPrep)).toEqual([
      { id: 'warm', phase: 'work', round: 0, left: 20 },
      { id: 'a', phase: 'work', round: 0, left: 4 },
      { id: 'a', phase: 'rest', round: 0, left: 3 },
      { id: 'b', phase: 'work', round: 0, left: 4 },
      { id: 'b', phase: 'rest', round: 0, left: 3 },
      { id: 'a', phase: 'work', round: 1, left: 4 },
      { id: 'a', phase: 'rest', round: 1, left: 3 },
      { id: 'b', phase: 'work', round: 1, left: 4 },
      { id: 'b', phase: 'rest', round: 1, left: 3 },
      { id: 'cool', phase: 'work', round: 1, left: 20 },
      { id: 'cool', phase: 'done', round: 1, left: 0 },
    ])
  })

  it.each([
    ['warm-up', 'warmup'],
    ['cool-down', 'cooldown'],
  ] as const)('plays a circuit of only %s items once', (_, block) => {
    const only: Workout = {
      ...timedWithPrep,
      items: ['x', 'y'].map((exerciseId) => ({
        ...timedWithPrep.items[0],
        exerciseId,
        block,
      })),
    }
    expect(walk(only)).toEqual([
      { id: 'x', phase: 'work', round: 0, left: 20 },
      { id: 'y', phase: 'work', round: 0, left: 20 },
      { id: 'y', phase: 'done', round: 0, left: 0 },
    ])
  })
})

describe('an empty workout', () => {
  it('is done from the start and stays so (timed)', () => {
    const s = initSession({ ...timed, items: [] })
    expect(s).toMatchObject({ phase: 'done', remaining: 0 })
    expect(advance(s)).toBe(s)
    expect(tick(s)).toBe(s)
  })
})
