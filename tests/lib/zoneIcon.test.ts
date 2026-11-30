import { describe, it, expect } from 'vitest'
import { zoneIcon } from '../../src/lib/zoneIcon'

describe('zoneIcon', () => {
  it.each([
    ['upper', 'upper'],
    ['core', 'core'],
    ['legs', 'legs'],
    ['full', 'dumbbell'],
  ] as const)('shows %s as %s', (zone, icon) => {
    expect(zoneIcon(zone)).toBe(icon)
  })
})
