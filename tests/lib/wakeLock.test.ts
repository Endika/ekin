import { describe, it, expect, vi, afterEach } from 'vitest'
import { requestWakeLock, releaseWakeLock } from '../../src/lib/wakeLock'

const install = (request: unknown) =>
  Object.defineProperty(navigator, 'wakeLock', {
    configurable: true,
    value: request === undefined ? undefined : { request },
  })

const grantingSentinel = () => {
  const sentinel = { release: vi.fn().mockResolvedValue(undefined) }
  const request = vi.fn().mockResolvedValue(sentinel)
  install(request)
  return { sentinel, request }
}

afterEach(async () => {
  await releaseWakeLock()
  install(undefined)
})

describe('wake lock', () => {
  it('asks for a screen lock and gives it back once', async () => {
    const { sentinel, request } = grantingSentinel()
    await requestWakeLock()
    expect(request).toHaveBeenCalledWith('screen')

    await releaseWakeLock()
    await releaseWakeLock()
    expect(sentinel.release).toHaveBeenCalledTimes(1)
  })

  it('does nothing where the API is missing', async () => {
    install(undefined)
    await expect(requestWakeLock()).resolves.toBeUndefined()
    await expect(releaseWakeLock()).resolves.toBeUndefined()
  })

  it('forgets the previous lock when a new request is refused', async () => {
    const { sentinel } = grantingSentinel()
    await requestWakeLock()
    install(vi.fn().mockRejectedValue(new Error('refused')))
    await requestWakeLock()

    await releaseWakeLock()
    expect(sentinel.release).not.toHaveBeenCalled()
  })
})
