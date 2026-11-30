import { describe, it, expect, beforeEach, vi } from 'vitest'
import { get } from 'svelte/store'
import { createSavedStore } from '../../src/stores/saved-store'
import {
  deleteWorkout,
  getWorkout,
  listWorkouts,
  saveWorkout,
} from '../../src/data/workouts-repo'
import type { Workout } from '../../src/domain/types'

const workout = (id: string, name: string, createdAt: number): Workout => ({
  id,
  name,
  zone: 'legs',
  createdAt,
  items: [],
})

beforeEach(async () => {
  for (const w of await listWorkouts()) await deleteWorkout(w.id)
})

describe('saved store', () => {
  it('starts empty, then loads the saved workouts on creation', async () => {
    await saveWorkout(workout('a', 'A', 10))
    const store = createSavedStore()
    expect(get(store)).toEqual([])
    await store.refresh()
    expect(get(store).map((w) => w.id)).toEqual(['a'])
  })

  it('loads without being asked to', async () => {
    await saveWorkout(workout('a', 'A', 10))
    const store = createSavedStore()
    await vi.waitFor(() => expect(get(store).map((w) => w.id)).toEqual(['a']))
  })

  it('remove deletes the workout and refreshes the list', async () => {
    await saveWorkout(workout('a', 'A', 10))
    await saveWorkout(workout('b', 'B', 20))
    const store = createSavedStore()
    await store.remove('a')
    expect(get(store).map((w) => w.id)).toEqual(['b'])
    expect(await getWorkout('a')).toBeUndefined()
  })

  it('rename saves the trimmed name and refreshes the list', async () => {
    const w = await saveWorkout(workout('a', 'Old', 10))
    const store = createSavedStore()
    await store.rename(w, '  New  ')
    expect(get(store)[0]).toMatchObject({ id: 'a', name: 'New', createdAt: 10 })
    expect((await getWorkout('a'))?.name).toBe('New')
  })

  it.each([
    ['blank', '   '],
    ['empty', ''],
    ['unchanged', 'Old'],
    ['unchanged apart from spaces', ' Old '],
  ])('rename ignores a %s name', async (_label, name) => {
    const w = await saveWorkout(workout('a', 'Old', 10))
    const store = createSavedStore()
    await store.refresh()
    await saveWorkout(workout('b', 'B', 20))
    await store.rename(w, name)
    expect((await getWorkout('a'))?.name).toBe('Old')
    expect(get(store).map((x) => x.id)).toEqual(['a'])
  })
})
