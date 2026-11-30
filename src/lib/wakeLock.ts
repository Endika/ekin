let sentinel: WakeLockSentinel | null = null

export async function requestWakeLock(): Promise<void> {
  try {
    sentinel = await navigator.wakeLock.request('screen')
  } catch {
    // Also reached where the API is missing, since navigator.wakeLock is then undefined.
    sentinel = null
  }
}

export async function releaseWakeLock(): Promise<void> {
  try {
    await sentinel?.release()
  } finally {
    sentinel = null
  }
}
