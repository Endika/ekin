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
  it('a curated id is dynamic', () => {
    const e = exercise({ id: 'Arm_Circles' })
    expect(isDynamicStretch(e)).toBe(true)
    expect(isStaticStretch(e)).toBe(false)
  })
})
