import { describe, it, expect, beforeEach, vi } from 'vitest'
import { get } from 'svelte/store'
import { createGeminiKey } from '../../src/stores/settings'

const AQ_KEY = 'AQ.' + 'Ab8RN6Kx_q-Zt0wPmY3vLs9JcHd2FeUg7oTiWnBa4XrQkVy1Ez'
const STORED = 'ekin:gemini-key'

beforeEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('geminiKey', () => {
  it('keeps a pasted AQ. key exactly, minus surrounding whitespace', () => {
    const geminiKey = createGeminiKey()
    geminiKey.set(`  ${AQ_KEY}\n`)
    expect(get(geminiKey)).toBe(AQ_KEY)
    expect(localStorage.getItem(STORED)).toBe(AQ_KEY)
  })

  it('starts with the key saved on the device, or empty', () => {
    expect(get(createGeminiKey())).toBe('')
    localStorage.setItem(STORED, AQ_KEY)
    expect(get(createGeminiKey())).toBe(AQ_KEY)
  })

  it('starts empty when storage cannot be read', () => {
    localStorage.setItem(STORED, AQ_KEY)
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(get(createGeminiKey())).toBe('')
  })

  it('setting a blank value forgets the key', () => {
    const geminiKey = createGeminiKey()
    geminiKey.set(AQ_KEY)
    geminiKey.set('   ')
    expect(localStorage.getItem(STORED)).toBeNull()
    expect(get(geminiKey)).toBe('')
  })

  it('clear forgets the key everywhere', () => {
    const geminiKey = createGeminiKey()
    geminiKey.set(AQ_KEY)
    geminiKey.clear()
    expect(localStorage.getItem(STORED)).toBeNull()
    expect(get(geminiKey)).toBe('')
  })
})
