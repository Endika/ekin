import { writable } from 'svelte/store'

const KEY = 'ekin:sound'

function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export function createSoundEnabled() {
  const { subscribe, set } = writable<boolean>(read())
  return {
    subscribe,
    set: (on: boolean) => {
      try {
        localStorage.setItem(KEY, on ? 'on' : 'off')
      } catch {
        /* ignore */
      }
      set(on)
    },
  }
}

export const soundEnabled = createSoundEnabled()
