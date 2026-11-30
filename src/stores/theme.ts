import { writable } from 'svelte/store'
import { applyTheme } from './themeAttribute'

export type Theme = 'system' | 'light' | 'dark'

const KEY = 'ekin:theme'

function read(): Theme {
  try {
    const t = localStorage.getItem(KEY)
    if (t === 'light' || t === 'dark') return t
  } catch {
    /* ignore */
  }
  return 'system'
}

export function createTheme() {
  const initial = read()
  const { subscribe, set } = writable<Theme>(initial)
  applyTheme(initial)
  return {
    subscribe,
    set: (theme: Theme) => {
      try {
        localStorage.setItem(KEY, theme)
      } catch {
        /* ignore */
      }
      applyTheme(theme)
      set(theme)
    },
  }
}

export const theme = createTheme()
