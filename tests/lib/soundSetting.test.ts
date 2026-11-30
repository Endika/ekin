import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { createSoundEnabled } from '../../src/lib/soundSetting'

beforeEach(() => localStorage.clear())

describe('soundEnabled', () => {
  it('defaults to on when nothing is stored', () => {
    expect(get(createSoundEnabled())).toBe(true)
  })

  it.each([
    [false, 'off'],
    [true, 'on'],
  ])('stores %s as %s and reads it back after a reload', (on, stored) => {
    createSoundEnabled().set(on)
    expect(localStorage.getItem('ekin:sound')).toBe(stored)
    expect(get(createSoundEnabled())).toBe(on)
  })

  it('defaults to on when localStorage is unavailable', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('storage disabled')
      },
    })

    try {
      const sound = createSoundEnabled()
      expect(get(sound)).toBe(true)
      expect(() => sound.set(false)).not.toThrow()
      expect(get(sound)).toBe(false)
    } finally {
      if (original) Object.defineProperty(globalThis, 'localStorage', original)
    }
  })
})
