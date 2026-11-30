import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { createBuilder } from '../../src/stores/builder'
import type { Workout } from '../../src/domain/types'

let builder: ReturnType<typeof createBuilder>

const ids = () => get(builder).items.map((i) => i.exerciseId)

beforeEach(() => {
  builder = createBuilder()
})

describe('builder store', () => {
  it('starts as an empty full-body workout named My workout', () => {
    expect(get(builder)).toMatchObject({
      name: 'My workout',
      zone: 'full',
      items: [],
    })
  })

  it('reset starts a fresh workout with the given name and zone', () => {
    builder.add('a')
    builder.reset('Legs day', 'legs')
    expect(get(builder)).toMatchObject({
      name: 'Legs day',
      zone: 'legs',
      items: [],
    })
  })

  it('load replaces the workout wholesale', () => {
    const w: Workout = {
      id: 'x',
      name: 'Loaded',
      zone: 'core',
      createdAt: 5,
      items: [],
    }
    builder.load(w)
    expect(get(builder)).toEqual(w)
  })

  it('adds, patches, moves and removes items', () => {
    builder.add('a')
    builder.add('b')
    builder.add('c')
    builder.patch(1, { reps: 99 })
    expect(get(builder).items[1]).toMatchObject({ exerciseId: 'b', reps: 99 })
    builder.move(0, 2)
    expect(ids()).toEqual(['b', 'c', 'a'])
    builder.remove(1)
    expect(ids()).toEqual(['b', 'a'])
  })

  it('renames and re-zones without touching the items', () => {
    builder.add('a')
    builder.rename('Renamed')
    builder.setZone('upper')
    expect(get(builder)).toMatchObject({ name: 'Renamed', zone: 'upper' })
    expect(ids()).toEqual(['a'])
  })

  it('setRounds keeps at least one round', () => {
    const rounds = (n: number) => {
      builder.setRounds(n)
      return get(builder).rounds
    }
    expect([rounds(5), rounds(1), rounds(0), rounds(-3)]).toEqual([5, 1, 1, 1])
  })

  it('setMode converts the workout to a timed circuit', () => {
    builder.add('a')
    builder.setMode('timed')
    expect(get(builder)).toMatchObject({ mode: 'timed', rounds: 3 })
    expect(get(builder).items[0].workSeconds).toBe(40)
  })
})
