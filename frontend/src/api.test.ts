import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ApiError,
  createTask,
  getBoard,
  getSessionStatus,
  listDeviceSessions,
  revokeDeviceSession,
  signOutOtherDevices,
  signIn,
  subscribeToBoardEvents,
} from './api'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Family Board API client', () => {
  it('loads session and board responses with same-origin credentials', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ authenticated: true }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ board: { id: 1, version: 4, columns: [] } }),
          { status: 200 },
        ),
      )
    vi.stubGlobal('fetch', fetchMock)

    await expect(getSessionStatus()).resolves.toBe(true)
    await expect(getBoard()).resolves.toMatchObject({ version: 4 })
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/auth/session',
      expect.objectContaining({ credentials: 'same-origin' }),
    )
  })

  it('sends JSON mutation bodies without exposing the access code in the URL', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ authenticated: true }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ board: { id: 1, version: 2, columns: [] } }),
          { status: 201 },
        ),
      )
    vi.stubGlobal('fetch', fetchMock)

    await signIn('private family code')
    await createTask({
      expectedVersion: 1,
      columnId: 'to-do',
      title: 'Help with dinner',
      details: '',
    })

    const loginCall = fetchMock.mock.calls[0]
    expect(loginCall?.[0]).toBe('/api/auth/login')
    expect(loginCall?.[1]?.body).toBe(
      JSON.stringify({ accessCode: 'private family code' }),
    )
    expect(loginCall?.[0]).not.toContain('private family code')
  })

  it('preserves safe server errors and converts network failures', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              error: {
                code: 'VERSION_CONFLICT',
                message: 'The board changed. Reload it and try again.',
              },
            }),
            { status: 409 },
          ),
        )
        .mockRejectedValueOnce(new TypeError('connection failed')),
    )

    await expect(getBoard()).rejects.toMatchObject({
      status: 409,
      code: 'VERSION_CONFLICT',
    })
    await expect(getBoard()).rejects.toEqual(
      new ApiError(
        0,
        'NETWORK_ERROR',
        'The server could not be reached. Check your connection and try again.',
      ),
    )
  })

  it('subscribes to valid board versions and closes the event stream', () => {
    class FakeEventSource {
      static instance: FakeEventSource
      readonly listeners = new Map<string, EventListener>()
      readonly close = vi.fn()
      readonly url: string
      readonly options: EventSourceInit

      constructor(url: string, options: EventSourceInit) {
        this.url = url
        this.options = options
        FakeEventSource.instance = this
      }

      addEventListener(type: string, listener: EventListener) {
        this.listeners.set(type, listener)
      }

      emit(type: string, data = '') {
        this.listeners.get(type)?.({ data } as MessageEvent<string>)
      }
    }
    vi.stubGlobal('EventSource', FakeEventSource)
    const onVersion = vi.fn()
    const onConnectionError = vi.fn()

    const close = subscribeToBoardEvents({ onVersion, onConnectionError })
    const source = FakeEventSource.instance
    expect(source.url).toBe('/api/board/events')
    expect(source.options).toEqual({ withCredentials: true })

    source.emit('ready', JSON.stringify({ version: 4 }))
    source.emit('board-updated', JSON.stringify({ version: 5 }))
    source.emit('board-updated', JSON.stringify({ version: 5.5 }))
    source.emit('board-updated', 'not json')
    source.emit('error')
    expect(onVersion.mock.calls).toEqual([[4], [5]])
    expect(onConnectionError).toHaveBeenCalledOnce()

    close()
    expect(source.close).toHaveBeenCalledOnce()
  })
})

describe('device session API', () => {
  it('lists, revokes, and bulk-revokes devices through same-origin requests', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            sessions: [
              {
                id: 'abc',
                deviceLabel: 'Chrome on Windows',
                createdAt: 1,
                lastSeenAt: 2,
                expiresAt: 3,
                current: true,
              },
            ],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ revokedCount: 2 }), { status: 200 }),
      )
    vi.stubGlobal('fetch', fetchMock)

    await expect(listDeviceSessions()).resolves.toHaveLength(1)
    await revokeDeviceSession('a/b')
    await expect(signOutOtherDevices()).resolves.toBe(2)

    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/auth/sessions/a%2Fb',
      expect.objectContaining({ method: 'DELETE', credentials: 'same-origin' }),
    )
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      '/api/auth/sessions/revoke-others',
      expect.objectContaining({ method: 'POST' }),
    )
  })
})
