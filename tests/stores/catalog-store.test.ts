import { describe, it, expect, afterEach } from 'vitest'
import { get } from 'svelte/store'
import {
  allExercises,
  query,
  visibleExercises,
  zoneFilter,
} from '../../src/stores/catalog-store'

afterEach(() => {
  zoneFilter.set('all')
  query.set('')
})

describe('catalog store', () => {
  it('starts on every zone with an empty search, showing the whole catalog', () => {
    expect(get(zoneFilter)).toBe('all')
    expect(get(query)).toBe('')
    expect(get(visibleExercises)).toEqual(allExercises)
  })

  it('narrows to one zone', () => {
    zoneFilter.set('legs')
    const shown = get(visibleExercises)
    expect(shown.length).toBeGreaterThan(0)
    expect(shown.length).toBeLessThan(allExercises.length)
    expect(shown.every((e) => e.zone === 'legs')).toBe(true)
  })

  it('narrows by name within the chosen zone', () => {
    const target = allExercises.find((e) => e.zone === 'core')!
    zoneFilter.set('core')
    query.set(target.name.toUpperCase())
    const shown = get(visibleExercises)
    expect(shown).toContain(target)
    expect(shown.every((e) => e.zone === 'core')).toBe(true)
  })
})
