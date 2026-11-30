import { describe, it, expect, beforeEach, vi } from 'vitest'
import { get } from 'svelte/store'
import { _, locale, waitLocale } from 'svelte-i18n'
import { setLocale, setupI18n } from '../../src/i18n'
import en from '../../src/i18n/locales/en.json'
import es from '../../src/i18n/locales/es.json'
import eu from '../../src/i18n/locales/eu.json'
import gl from '../../src/i18n/locales/gl.json'
import ca from '../../src/i18n/locales/ca.json'
import va from '../../src/i18n/locales/va.json'

const STORED = 'ekin:locale'

function browserLanguage(language: string) {
  vi.spyOn(navigator, 'language', 'get').mockReturnValue(language)
}

async function startedIn() {
  setupI18n()
  await waitLocale()
  return get(locale)
}

beforeEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('locale detection', () => {
  it('prefers the saved locale over the browser language', async () => {
    localStorage.setItem(STORED, 'eu')
    browserLanguage('es-ES')
    expect(await startedIn()).toBe('eu')
  })

  it.each([
    ['es-ES', 'es'],
    ['ca', 'ca'],
    ['fr-FR', 'en'],
  ])(
    'uses the browser language %s when nothing is saved: %s',
    async (lang, expected) => {
      browserLanguage(lang)
      expect(await startedIn()).toBe(expected)
    },
  )

  it('ignores a saved locale that is not supported', async () => {
    localStorage.setItem(STORED, 'xx')
    browserLanguage('gl-ES')
    expect(await startedIn()).toBe('gl')
  })

  it('starts in English when the browser reports no language', async () => {
    browserLanguage('')
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue([])
    expect(await startedIn()).toBe('en')
  })

  it('shows English messages for a locale it has none for', async () => {
    setupI18n()
    await locale.set('fr')
    expect(get(_)('nav.build')).toBe(en.nav.build)
  })
})

describe('setLocale', () => {
  it('saves the choice and switches the active locale', async () => {
    setupI18n()
    setLocale('gl')
    await waitLocale()
    expect(localStorage.getItem(STORED)).toBe('gl')
    expect(get(locale)).toBe('gl')
  })

  it('serves the messages of every locale', async () => {
    const all = { en, es, eu, gl, ca, va } as const
    setupI18n()
    for (const [code, messages] of Object.entries(all)) {
      setLocale(code as keyof typeof all)
      await waitLocale()
      expect(get(_)('zone.legs'), code).toBe(messages.zone.legs)
    }
  })
})
