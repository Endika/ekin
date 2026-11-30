import { openDB, type IDBPDatabase } from 'idb'

export function openEkinDb(): Promise<IDBPDatabase> {
  return openDB('ekin', 1, {
    upgrade(db) {
      db.createObjectStore('workouts', { keyPath: 'id' })
      const sessions = db.createObjectStore('sessions', { keyPath: 'id' })
      sessions.createIndex('byStartedAt', 'startedAt')
    },
  })
}
