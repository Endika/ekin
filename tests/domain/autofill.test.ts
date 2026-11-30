import { describe, it, expect } from 'vitest'
import { autofill } from '../../src/domain/autofill'
import { loadCatalog } from '../../src/domain/catalog'
import { isDynamicStretch, isStaticStretch } from '../../src/domain/stretches'
import type { Exercise, Level, Workout, Zone } from '../../src/domain/types'

const ex = (
  id: string,
  zone: Zone,
  level: Level,
  category = 'strength',
): Exercise => ({
  id,
  name: id.toUpperCase(),
  zone,
  level,
  category,
  primaryMuscles: [],
  instructions: [],
  images: [],
})

const catalog: Exercise[] = [
  ex('a', 'legs', 'beginner'),
  ex('b', 'legs', 'expert'),
  ex('c', 'core', 'beginner'),
  ex('d', 'full', 'beginner'),
  ex('e', 'legs', 'intermediate'),
]

const zoneOf = (id: string) => catalog.find((x) => x.id === id)!.zone
const levelOf = (id: string) => catalog.find((x) => x.id === id)!.level

// each item costs 3 * (10*3 + 30) = 180s with the defaults
const ITEM_SECONDS = 180

describe('autofill', () => {
  it('only picks exercises of the requested zone or full body', () => {
    const w = autofill(catalog, { zone: 'legs', minutes: 60, level: 'expert' })
    expect(w.items.length).toBeGreaterThan(0)
    for (const it of w.items) {
      expect(['legs', 'full']).toContain(zoneOf(it.exerciseId))
    }
  })

  it('never exceeds the requested level', () => {
    const w = autofill(catalog, {
      zone: 'legs',
      minutes: 60,
      level: 'beginner',
    })
    for (const it of w.items) {
      expect(levelOf(it.exerciseId)).toBe('beginner')
    }
  })

  it('is deterministic in its selection for the same input', () => {
    const a = autofill(catalog, { zone: 'legs', minutes: 30, level: 'expert' })
    const b = autofill(catalog, { zone: 'legs', minutes: 30, level: 'expert' })
    expect(a.items).toEqual(b.items)
  })

  it('roughly fits the time budget (≤ budget + one item slack)', () => {
    const w = autofill(catalog, { zone: 'legs', minutes: 10, level: 'expert' })
    const total = w.items.length * ITEM_SECONDS
    expect(total).toBeLessThanOrEqual(10 * 60 + ITEM_SECONDS)
  })

  it('gives at least as many items for a larger budget', () => {
    const small = autofill(catalog, {
      zone: 'legs',
      minutes: 5,
      level: 'expert',
    })
    const large = autofill(catalog, {
      zone: 'legs',
      minutes: 30,
      level: 'expert',
    })
    expect(large.items.length).toBeGreaterThanOrEqual(small.items.length)
  })

  it('returns an empty workout when no zone nor full-body exercise matches', () => {
    // full-body exercises apply to every zone by design, so exclude them here
    const noFull = catalog.filter((e) => e.zone !== 'full')
    const w = autofill(noFull, { zone: 'upper', minutes: 30, level: 'expert' })
    expect(w.items).toEqual([])
  })

  it('fills a full-body workout from every zone (no exercise is tagged "full")', () => {
    const w = autofill(catalog, { zone: 'full', minutes: 60, level: 'expert' })
    expect(w.items.length).toBeGreaterThan(0)
    const zones = new Set(w.items.map((it) => zoneOf(it.exerciseId)))
    expect(zones.size).toBeGreaterThan(1) // draws across multiple zones
  })

  it('different variants surface a different set of exercises', () => {
    const wide = [
      ex('a1', 'legs', 'beginner'),
      ex('a2', 'legs', 'beginner'),
      ex('a3', 'legs', 'beginner'),
      ex('a4', 'legs', 'beginner'),
      ex('a5', 'legs', 'beginner'),
      ex('a6', 'legs', 'beginner'),
    ]
    const first = autofill(wide, { zone: 'legs', minutes: 6, level: 'expert' })
    const second = autofill(wide, {
      zone: 'legs',
      minutes: 6,
      level: 'expert',
      variant: 1,
    })
    const ids = (w: { items: { exerciseId: string }[] }) =>
      w.items.map((i) => i.exerciseId)
    expect(ids(first)).not.toEqual(ids(second))
  })

  it('picks by id and fills the budget without overshooting it', () => {
    const six = ['f', 'b', 'e', 'a', 'd', 'c'].map((id) =>
      ex(id, 'legs', 'beginner'),
    )
    const mainIds = (minutes: number) =>
      autofill(six, { zone: 'legs', minutes, level: 'beginner' }).items.map(
        (i) => i.exerciseId,
      )
    expect(mainIds(9)).toEqual(['a', 'b', 'c'])
    expect(mainIds(6)).toEqual(['a', 'b'])
    expect(mainIds(1)).toEqual(['a'])
  })

  it('interleaves the zones of a full-body routine', () => {
    const m = (id: string, zone: Zone, muscle: string): Exercise => ({
      ...ex(id, zone, 'beginner'),
      primaryMuscles: [muscle],
    })
    const cat = [
      m('a', 'legs', 'quads'),
      m('b', 'legs', 'calves'),
      m('c', 'core', 'abs'),
    ]
    const w = autofill(cat, { zone: 'full', minutes: 30, level: 'beginner' })
    expect(w.items.map((i) => i.exerciseId)).toEqual(['a', 'c', 'b'])
  })

  it('is deterministic for the same variant', () => {
    const input = {
      zone: 'legs' as Zone,
      minutes: 30,
      level: 'expert' as Level,
      variant: 2,
    }
    expect(autofill(catalog, input).items).toEqual(
      autofill(catalog, input).items,
    )
  })

  it('keeps stretching out of the main block', () => {
    const withStretch = [
      ex('s', 'legs', 'beginner', 'strength'),
      ex('st', 'legs', 'beginner', 'stretching'),
    ]
    const w = autofill(withStretch, {
      zone: 'legs',
      minutes: 60,
      level: 'expert',
    })
    const mainIds = w.items
      .filter((i) => (i.block ?? 'main') === 'main')
      .map((i) => i.exerciseId)
    expect(mainIds).toEqual(['s'])
    // …but it is still used, as a cool-down
    expect(w.items.some((i) => i.block === 'cooldown')).toBe(true)
  })

  it('alternates muscles instead of stacking variations of one move', () => {
    // Four chest variations that sort together by id, plus two other muscles.
    const m = (id: string, muscle: string): Exercise => ({
      ...ex(id, 'upper', 'beginner'),
      primaryMuscles: [muscle],
    })
    const wide = [
      m('push-a', 'chest'),
      m('push-b', 'chest'),
      m('push-c', 'chest'),
      m('push-d', 'chest'),
      m('tri-a', 'triceps'),
      m('sho-a', 'shoulders'),
    ]
    const w = autofill(wide, { zone: 'upper', minutes: 9, level: 'expert' })
    const muscles = w.items.map(
      (i) => wide.find((e) => e.id === i.exerciseId)!.primaryMuscles[0],
    )
    // The first three picks must not all be chest.
    expect(new Set(muscles.slice(0, 3)).size).toBeGreaterThan(1)
  })

  it('never puts two rungs of the same chain in one routine', () => {
    const cat = loadCatalog()
    const byId = new Map(cat.map((e) => [e.id, e]))
    for (const zone of ['upper', 'core', 'legs'] as const) {
      for (let variant = 0; variant < 6; variant++) {
        const w = autofill(cat, {
          zone,
          minutes: 60,
          level: 'expert',
          variant,
        })
        const chains = w.items
          .filter((i) => (i.block ?? 'main') === 'main')
          .map((i) => byId.get(i.exerciseId)!.chain?.id)
          .filter(Boolean)
        expect(new Set(chains).size).toBe(chains.length)
      }
    }
  })

  it('walks the chain across variants instead of always offering the easiest rung', () => {
    // A chain whose first step holds several equally hard alternatives: rotating by
    // position would walk sideways through those three and never climb.
    const rung = (id: string, step: number): Exercise => ({
      ...ex(id, 'upper', 'beginner'),
      primaryMuscles: ['chest'],
      chain: { id: 'push', step },
    })
    const cat = [
      rung('c-easy-a', 0),
      rung('c-easy-b', 0),
      rung('c-easy-c', 0),
      rung('b-mid', 1),
      rung('a-hard', 2),
    ]
    const stepOf = (id: string) => cat.find((e) => e.id === id)!.chain!.step
    const seen: number[] = []
    for (let variant = 0; variant < 3; variant++) {
      const w = autofill(cat, {
        zone: 'upper',
        minutes: 60,
        level: 'expert',
        variant,
      })
      const main = w.items.filter((i) => (i.block ?? 'main') === 'main')
      expect(main).toHaveLength(1) // one rung per chain, always
      seen.push(stepOf(main[0].exerciseId))
    }
    expect(seen).toEqual([0, 1, 2])
  })

  it('builds the session as warm-up, main, cool-down in that order', () => {
    const w = autofill(loadCatalog(), {
      zone: 'legs',
      minutes: 45,
      level: 'intermediate',
    })
    const blocks = w.items.map((i) => i.block ?? 'main')
    expect(blocks).toContain('warmup')
    expect(blocks).toContain('main')
    expect(blocks).toContain('cooldown')
    // no interleaving: each block is one contiguous run, in order
    const order = ['warmup', 'main', 'cooldown']
    const runs = blocks.filter((b, i) => b !== blocks[i - 1])
    expect(runs).toEqual(order)
  })

  it('warms up with movement and cools down with held stretches', () => {
    const cat = loadCatalog()
    const byId = new Map(cat.map((e) => [e.id, e]))
    const w = autofill(cat, {
      zone: 'legs',
      minutes: 45,
      level: 'intermediate',
    })
    const blocksSeen = new Set(w.items.map((i) => i.block))
    expect([...blocksSeen]).toEqual(
      expect.arrayContaining(['warmup', 'cooldown']),
    )
    for (const it of w.items) {
      const e = byId.get(it.exerciseId)!
      if (it.block === 'warmup') expect(isDynamicStretch(e)).toBe(true)
      if (it.block === 'cooldown') expect(isStaticStretch(e)).toBe(true)
    }
  })

  it('stretches the muscles the session actually worked', () => {
    const cat = loadCatalog()
    const byId = new Map(cat.map((e) => [e.id, e]))
    const w = autofill(cat, { zone: 'upper', minutes: 45, level: 'expert' })
    const worked = new Set(
      w.items
        .filter((i) => (i.block ?? 'main') === 'main')
        .flatMap((i) => byId.get(i.exerciseId)!.primaryMuscles),
    )
    const cooldown = w.items.filter((i) => i.block === 'cooldown')
    expect(cooldown.length).toBeGreaterThan(0)
    // an upper-body session must not send you off stretching hamstrings
    expect(
      cooldown.some((i) =>
        byId.get(i.exerciseId)!.primaryMuscles.some((m) => worked.has(m)),
      ),
    ).toBe(true)
  })

  it('fits warm-up and cool-down inside the requested minutes', () => {
    const minutes = 30
    const w = autofill(loadCatalog(), {
      zone: 'legs',
      minutes,
      level: 'intermediate',
    })
    const seconds = w.items.reduce(
      (sum, i) =>
        sum +
        (i.block === 'main'
          ? i.sets * (i.reps * 3 + i.restSeconds)
          : (i.workSeconds ?? 0)),
      0,
    )
    expect(seconds).toBeLessThanOrEqual(minutes * 60 + ITEM_SECONDS)
  })

  it('returns a valid editable workout', () => {
    const w = autofill(catalog, { zone: 'legs', minutes: 20, level: 'expert' })
    expect(w.id).toBeTruthy()
    expect(w.name).toBe('Legs · 20 min')
    expect(w.zone).toBe('legs')
    for (const it of w.items) {
      expect(it.sets).toBeGreaterThan(0)
      expect(it.reps).toBeGreaterThan(0)
      expect(it.restSeconds).toBeGreaterThanOrEqual(0)
    }
  })
})

const withMuscles = (e: Exercise, muscles: string[]): Exercise => ({
  ...e,
  primaryMuscles: muscles,
})

// 'Arm_Circles' and 'Sit_Squats' are on the curated dynamic list of stretches.ts; the
// 'st*' ids are unknown to it, so they classify as static and belong in the cool-down.
const circuitCatalog: Exercise[] = [
  withMuscles(ex('s1', 'legs', 'beginner', 'strength'), ['quadriceps']),
  withMuscles(ex('s2', 'core', 'beginner', 'strength'), ['abdominals']),
  withMuscles(ex('p1', 'legs', 'beginner', 'plyometrics'), ['quadriceps']),
  withMuscles(ex('c1', 'full', 'beginner', 'cardio'), ['hamstrings']),
  withMuscles(ex('Arm_Circles', 'upper', 'beginner', 'stretching'), [
    'shoulders',
  ]),
  withMuscles(ex('Front_Leg_Raises', 'legs', 'beginner', 'stretching'), [
    'quadriceps',
  ]),
  withMuscles(ex('Groiners', 'legs', 'beginner', 'stretching'), ['hamstrings']),
  withMuscles(ex('Sit_Squats', 'legs', 'beginner', 'stretching'), [
    'quadriceps',
  ]),
  withMuscles(ex('st1', 'core', 'beginner', 'stretching'), ['abdominals']),
  withMuscles(ex('st2', 'legs', 'beginner', 'stretching'), ['hamstrings']),
]
const catOf = (id: string) => circuitCatalog.find((x) => x.id === id)!.category
const circuitEx = (id: string) => circuitCatalog.find((x) => x.id === id)!
const blocks = (w: Workout, block: string) =>
  w.items.filter((i) => (i.block ?? 'main') === block)
const idsOf = (items: { exerciseId: string }[]) =>
  items.map((i) => i.exerciseId)

const CIRCUIT_INTERVAL = 60 // 40s work + 20s rest
const STRETCH_SECONDS = 30

describe('autofill — circuit goal', () => {
  it('returns a timed workout with rounds and work/rest per item', () => {
    const w = autofill(circuitCatalog, {
      zone: 'full',
      minutes: 20,
      level: 'beginner',
      goal: 'circuit',
    })
    expect(w.mode).toBe('timed')
    expect(w.rounds).toBeGreaterThanOrEqual(2)
    expect(w.items.length).toBeGreaterThan(0)
    for (const it of blocks(w, 'main')) {
      expect(it.workSeconds).toBeGreaterThan(0)
      expect(it.restSeconds).toBeGreaterThan(0)
    }
  })

  it('prefers plyometrics/cardio and drops stretching', () => {
    const w = autofill(circuitCatalog, {
      zone: 'full',
      minutes: 20,
      level: 'beginner',
      goal: 'circuit',
    })
    const cats = blocks(w, 'main').map((it) => catOf(it.exerciseId))
    expect(cats).not.toContain('stretching') // stretching excluded from the circuit
    // the energetic ones come first, and nothing is picked twice
    expect(cats.slice(0, 2).sort()).toEqual(['cardio', 'plyometrics'])
    expect(idsOf(blocks(w, 'main')).sort()).toEqual(['c1', 'p1', 's1', 's2'])
  })

  it('is deterministic for the same variant', () => {
    const inp = {
      zone: 'full' as const,
      minutes: 20,
      level: 'beginner' as const,
      goal: 'circuit' as const,
      variant: 2,
    }
    expect(autofill(circuitCatalog, inp).items).toEqual(
      autofill(circuitCatalog, inp).items,
    )
  })

  it('different variants surface a different set of exercises', () => {
    // 9 candidates, window of 6 → variant 0 and variant 1 pick different sets.
    const big: Exercise[] = Array.from({ length: 9 }, (_, i) =>
      ex(`p${i}`, 'full', 'beginner', 'plyometrics'),
    )
    const v0 = autofill(big, {
      zone: 'full',
      minutes: 20,
      level: 'beginner',
      goal: 'circuit',
      variant: 0,
    })
    const v1 = autofill(big, {
      zone: 'full',
      minutes: 20,
      level: 'beginner',
      goal: 'circuit',
      variant: 1,
    })
    const ids0 = v0.items.map((i) => i.exerciseId)
    const ids1 = v1.items.map((i) => i.exerciseId)
    expect(ids0).not.toEqual(ids1)
    expect(ids0).toHaveLength(6)
  })

  it("goal 'strength' matches the default rep-based output", () => {
    const base = {
      zone: 'legs' as const,
      minutes: 20,
      level: 'expert' as const,
    }
    const a = autofill(catalog, base)
    const b = autofill(catalog, { ...base, goal: 'strength' })
    expect(b.mode).toBeUndefined()
    expect(b.items).toEqual(a.items)
  })

  const circuit = (minutes: number, variant = 0) =>
    autofill(circuitCatalog, {
      zone: 'full',
      minutes,
      level: 'beginner',
      goal: 'circuit',
      variant,
    })

  it('builds the circuit as warm-up, main, cool-down in that order', () => {
    const w = circuit(20)
    expect(blocks(w, 'warmup').length).toBeGreaterThan(0)
    expect(blocks(w, 'cooldown').length).toBeGreaterThan(0)
    // every item declares its block, and each block is one contiguous run
    const seen = w.items.map((i) => i.block)
    expect(seen).not.toContain(undefined)
    const runs = seen.filter((b, i) => b !== seen[i - 1])
    expect(runs).toEqual(['warmup', 'main', 'cooldown'])
  })

  it('warms up with movement and cools down with held stretches', () => {
    const w = circuit(20)
    // without prep both loops below would be vacuous and pass on an empty session
    expect(blocks(w, 'warmup').length).toBeGreaterThan(0)
    expect(blocks(w, 'cooldown').length).toBeGreaterThan(0)
    for (const it of blocks(w, 'warmup')) {
      expect(isDynamicStretch(circuitEx(it.exerciseId))).toBe(true)
      expect(it).toMatchObject({ workSeconds: STRETCH_SECONDS, restSeconds: 0 })
    }
    for (const it of blocks(w, 'cooldown')) {
      expect(isStaticStretch(circuitEx(it.exerciseId))).toBe(true)
    }
  })

  it('keeps the whole session near the requested minutes, prep included', () => {
    const minutes = 20
    const w = circuit(minutes)
    const perRound = blocks(w, 'main').length * CIRCUIT_INTERVAL
    const prepSeconds = w.items
      .filter((i) => i.block !== 'main')
      .reduce((sum, i) => sum + (i.workSeconds ?? 0), 0)
    const total = w.rounds! * perRound + prepSeconds
    // rounds are whole, so the budget can only be met to within one round
    expect(Math.abs(total - minutes * 60)).toBeLessThanOrEqual(perRound)
  })

  it('clamps the rounds between the minimum and the maximum', () => {
    expect(circuit(3).rounds).toBe(2)
    expect(circuit(120).rounds).toBe(6)
  })

  it('names the session after the minutes asked for, not the circuit time', () => {
    expect(circuit(20).name).toBe('Full · HIIT 20 min')
  })

  it('rotates the prep with the variant too', () => {
    expect(idsOf(blocks(circuit(20, 1), 'warmup'))).not.toEqual(
      idsOf(blocks(circuit(20), 'warmup')),
    )
    expect(idsOf(blocks(circuit(20, 1), 'cooldown'))).not.toEqual(
      idsOf(blocks(circuit(20), 'cooldown')),
    )
    // …and stays stable for a given one
    expect(idsOf(circuit(20, 1).items)).toEqual(idsOf(circuit(20, 1).items))
  })

  it('adds no prep when there is nothing to warm up for', () => {
    const onlyStretches = circuitCatalog.filter(
      (e) => e.category === 'stretching',
    )
    const w = autofill(onlyStretches, {
      zone: 'full',
      minutes: 20,
      level: 'beginner',
      goal: 'circuit',
    })
    expect(w.items).toEqual([])
  })
})

/**
 * Prep is paid for in whole 30s stretches, so reserving a share of the budget for it is not
 * the same as spending that share. The session has to get back whatever the stretches did
 * not actually cost.
 */
describe('autofill — prep costs only what it spends', () => {
  // A one-exercise circuit costs 60s a round, small enough that the tenth of a short
  // session that used to be set aside for stretches shows up as a whole missing round.
  const tinyCircuit: Exercise[] = [
    withMuscles(ex('p1', 'legs', 'beginner', 'plyometrics'), ['quadriceps']),
    withMuscles(ex('Sit_Squats', 'legs', 'beginner', 'stretching'), [
      'quadriceps',
    ]),
    withMuscles(ex('st1', 'legs', 'beginner', 'stretching'), ['quadriceps']),
  ]

  it('spends a short HIIT entirely on rounds when no stretch fits in it', () => {
    // 3 min set 18s aside at each end, and the cheapest stretch costs 30
    const w = autofill(tinyCircuit, {
      zone: 'legs',
      minutes: 3,
      level: 'beginner',
      goal: 'circuit',
    })
    expect(w.items.map((i) => i.block)).toEqual(['main'])
    expect(w.rounds).toBe(3)
    expect(w.rounds! * CIRCUIT_INTERVAL).toBe(3 * 60)
  })

  // 7 minutes sets 42s aside at each end but buys one 30s hold with it, so 12s at each end
  // were reserved and never spent — which was enough to cost the session a whole exercise.
  const shortStrength: Exercise[] = [
    withMuscles(ex('s1', 'legs', 'beginner'), ['quadriceps']),
    withMuscles(ex('s2', 'legs', 'beginner'), ['hamstrings']),
    withMuscles(ex('s3', 'legs', 'beginner'), ['glutes']),
    withMuscles(ex('Sit_Squats', 'legs', 'beginner', 'stretching'), [
      'quadriceps',
    ]),
    withMuscles(ex('st1', 'legs', 'beginner', 'stretching'), ['quadriceps']),
  ]

  it('hands the rep-based path the seconds its prep could not spend', () => {
    const w = autofill(shortStrength, {
      zone: 'legs',
      minutes: 7,
      level: 'beginner',
    })
    expect(blocks(w, 'main')).toHaveLength(2)
    expect(blocks(w, 'warmup')).toHaveLength(1)
    expect(blocks(w, 'cooldown')).toHaveLength(1)
    const seconds = w.items.reduce(
      (sum, i) =>
        sum + (i.block === 'main' ? ITEM_SECONDS : (i.workSeconds ?? 0)),
      0,
    )
    expect(seconds).toBe(7 * 60)
  })
})

describe('autofill — which stretches the prep picks', () => {
  const stretch = (id: string, zone: Zone, muscles: string[]): Exercise =>
    withMuscles(ex(id, zone, 'beginner', 'stretching'), muscles)
  const cooldownIds = (cat: Exercise[], zone: Zone, minutes: number) =>
    idsOf(
      blocks(autofill(cat, { zone, minutes, level: 'beginner' }), 'cooldown'),
    )

  // Static stretches by id: a-near and d-hit sit in the zone, c-out does not.
  // b-hit and d-hit train what the session works; d-hit also lists a muscle it does not.
  const pool: Exercise[] = [
    stretch('d-hit', 'legs', ['calves', 'quadriceps']),
    withMuscles(ex('s1', 'legs', 'beginner'), ['quadriceps']),
    stretch('b-hit', 'legs', ['quadriceps']),
    stretch('c-out', 'core', ['abdominals']),
    stretch('a-near', 'legs', ['hamstrings']),
  ]

  it.each([
    ['a zone', 'legs', ['b-hit', 'd-hit', 'a-near']],
    ['full body', 'full', ['b-hit', 'd-hit', 'a-near', 'c-out']],
  ] as const)(
    'puts the worked muscles first, then the rest of %s',
    (_, zone, expected) => {
      expect(cooldownIds(pool, zone, 20)).toEqual(expected)
    },
  )

  it('matches the stretches to what the budget-reserving pass trains', () => {
    // 7 minutes holds back 42s for prep but buys a single 30s stretch, so the main block
    // ends up two exercises long while only the first was in view when stretches were chosen.
    const cat = [
      withMuscles(ex('s1', 'legs', 'beginner'), ['quadriceps']),
      withMuscles(ex('s2', 'legs', 'beginner'), ['hamstrings']),
      withMuscles(ex('s3', 'legs', 'beginner'), ['glutes']),
      stretch('a-ham', 'legs', ['hamstrings']),
      stretch('z-quad', 'legs', ['quadriceps']),
    ]
    expect(cooldownIds(cat, 'legs', 7)).toEqual(['z-quad'])
  })

  it('counts a circuit round in whole rounds of what is left after prep', () => {
    const cat = [
      ...['p1', 'p2', 'p3'].map((id) =>
        withMuscles(ex(id, 'legs', 'beginner', 'plyometrics'), ['quadriceps']),
      ),
      stretch('Sit_Squats', 'legs', ['quadriceps']),
      stretch('st1', 'legs', ['quadriceps']),
    ]
    const w = autofill(cat, {
      zone: 'legs',
      minutes: 11,
      level: 'beginner',
      goal: 'circuit',
    })
    expect(w.items.map((i) => i.block)).toEqual([
      'warmup',
      'main',
      'main',
      'main',
      'cooldown',
    ])
    // 660s - 60s of prep = 600s over a 180s round
    expect(w.rounds).toBe(3)
  })
})
