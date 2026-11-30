import { describe, it, expect, beforeEach, vi } from 'vitest'
import { get } from 'svelte/store'
import { createTheme } from '../../src/stores/theme'

const attribute = () => document.documentElement.getAttribute('data-theme')

beforeEach(() => {
  localStorage.clear()
  document.documentElement.removeAttribute('data-theme')
  vi.restoreAllMocks()
})

describe('theme store', () => {
  it('restores the stored theme and applies it', () => {
    for (const stored of ['light', 'dark'] as const) {
      localStorage.setItem('ekin:theme', stored)
      expect(get(createTheme()), stored).toBe(stored)
      expect(attribute(), stored).toBe(stored)
    }
  })

  it('falls back to system when nothing valid is stored', () => {
    for (const stored of [null, 'system', 'sepia', '']) {
      document.documentElement.setAttribute('data-theme', 'dark')
      localStorage.clear()
      if (stored !== null) localStorage.setItem('ekin:theme', stored)
      expect(get(createTheme()), String(stored)).toBe('system')
      expect(attribute(), String(stored)).toBeNull()
    }
  })

  it('falls back to system when storage cannot be read', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(get(createTheme())).toBe('system')
  })

  it('set persists, applies and publishes the theme', () => {
    const theme = createTheme()
    theme.set('dark')
    expect(localStorage.getItem('ekin:theme')).toBe('dark')
    expect(attribute()).toBe('dark')
    expect(get(theme)).toBe('dark')
    theme.set('system')
    expect(attribute()).toBeNull()
  })

  it('set still applies the theme when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const theme = createTheme()
    theme.set('light')
    expect(attribute()).toBe('light')
    expect(get(theme)).toBe('light')
  })
})
