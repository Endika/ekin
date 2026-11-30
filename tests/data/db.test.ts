import { describe, it, expect, beforeEach } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { openEkinDb } from '../../src/data/db'

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

describe('openEkinDb', () => {
  it('creates the workouts and sessions stores, sessions indexed by start', async () => {
    const db = await openEkinDb()
    expect(db).toMatchObject({ name: 'ekin', version: 1 })
    expect([...db.objectStoreNames]).toEqual(['sessions', 'workouts'])

    const sessions = db.transaction('sessions').store
    expect(sessions.keyPath).toBe('id')
    expect(sessions.index('byStartedAt').keyPath).toBe('startedAt')
    expect(db.transaction('workouts').store.keyPath).toBe('id')
    db.close()
  })
})
