import { writable } from 'svelte/store'
import type { Workout, WorkoutItem, WorkoutMode, Zone } from '../domain/types'
import {
  newWorkout,
  addItem,
  updateItem,
  removeItem,
  moveItem,
  setWorkoutMode,
} from '../domain/workout'

export function createBuilder() {
  const { subscribe, set, update } = writable<Workout>(
    newWorkout('My workout', 'full'),
  )
  return {
    subscribe,
    reset: (name: string, zone: Zone) => set(newWorkout(name, zone)),
    load: (w: Workout) => set(w),
    add: (exerciseId: string) => update((w) => addItem(w, exerciseId)),
    patch: (i: number, p: Partial<WorkoutItem>) =>
      update((w) => updateItem(w, i, p)),
    remove: (i: number) => update((w) => removeItem(w, i)),
    move: (from: number, to: number) => update((w) => moveItem(w, from, to)),
    rename: (name: string) => update((w) => ({ ...w, name })),
    setZone: (zone: Zone) => update((w) => ({ ...w, zone })),
    // Timed-circuit edit: rounds is the only circuit-level control; work/rest
    // are edited per exercise on each item (via patch).
    setRounds: (rounds: number) =>
      update((w) => ({ ...w, rounds: Math.max(1, rounds) })),
    setMode: (mode: WorkoutMode) => update((w) => setWorkoutMode(w, mode)),
  }
}

export const builder = createBuilder()
