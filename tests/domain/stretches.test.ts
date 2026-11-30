import { describe, it, expect } from 'vitest'
import { isDynamicStretch, isStaticStretch } from '../../src/domain/stretches'
import type { Exercise } from '../../src/domain/types'

const exercise = (patch: Partial<Exercise>): Exercise => ({
  id: 'unknown',
  name: 'X',
  zone: 'core',
  level: 'beginner',
  category: 'stretching',
  primaryMuscles: [],
  instructions: [],
  images: [],
  ...patch,
})

describe('stretch classification', () => {
  it.each([
    ['a curated id', { id: 'Arm_Circles' }, 'dynamic'],
    ['an unknown id', { id: 'unknown' }, 'static'],
    [
      'a curated id declared static',
      { id: 'Arm_Circles', stretchKind: 'static' },
      'static',
    ],
    ['an unknown id declared dynamic', { stretchKind: 'dynamic' }, 'dynamic'],
    [
      'a non-stretch with a curated id',
      { id: 'Arm_Circles', category: 'strength' },
      'none',
    ],
    [
      'a non-stretch declared static',
      { stretchKind: 'static', category: 'strength' },
      'none',
    ],
  ] as const)('%s', (_, patch, kind) => {
    const e = exercise(patch)
    expect(isDynamicStretch(e)).toBe(kind === 'dynamic')
    expect(isStaticStretch(e)).toBe(kind === 'static')
  })
})
