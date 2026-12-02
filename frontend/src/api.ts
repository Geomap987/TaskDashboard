import type { FamilyBoard } from './board'

interface ErrorPayload {
  error?: {
    code?: unknown
    message?: unknown
  }
}

interface BoardPayload {
  board: FamilyBoard
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(
    status: number,
    code: string,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      ...init,
      credentials: 'same-origin',
      headers: {
        ...(init?.body === undefined ? {} : { 'content-type': 'application/json' }),
        ...init?.headers,
      },
    })
  } catch {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'The server could not be reached. Check your connection and try again.',
    )
  }

  const text = await response.text()
  let payload: unknown
  if (text !== '') {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = undefined
    }
  }

  if (!response.ok) {
    const error = (payload as ErrorPayload | undefined)?.error
    throw new ApiError(
      response.status,
      typeof error?.code === 'string' ? error.code : 'REQUEST_FAILED',
      typeof error?.message === 'string'
        ? error.message
        : 'The request could not be completed.',
    )
  }

  return payload as T
}

export async function getSessionStatus(): Promise<boolean> {
  const result = await request<{ authenticated: boolean }>('/api/auth/session')
  return result.authenticated
}

export async function signIn(accessCode: string): Promise<void> {
  await request<{ authenticated: true }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ accessCode }),
  })
}

export async function signOut(): Promise<void> {
  await request<void>('/api/auth/logout', { method: 'POST' })
}

export interface DeviceSession {
  id: string
  deviceLabel: string
  createdAt: number
  lastSeenAt: number
  expiresAt: number
  current: boolean
}

export async function listDeviceSessions(): Promise<DeviceSession[]> {
  return (await request<{ sessions: DeviceSession[] }>('/api/auth/sessions'))
    .sessions
}

export async function revokeDeviceSession(sessionId: string): Promise<void> {
  await request<void>(
    '/api/auth/sessions/' + encodeURIComponent(sessionId),
    { method: 'DELETE' },
  )
}

export async function signOutOtherDevices(): Promise<number> {
  return (
    await request<{ revokedCount: number }>(
      '/api/auth/sessions/revoke-others',
      { method: 'POST' },
    )
  ).revokedCount
}

export async function getBoard(): Promise<FamilyBoard> {
  return (await request<BoardPayload>('/api/board')).board
}

export function subscribeToBoardEvents(callbacks: {
  onVersion: (version: number) => void
  onConnectionError: () => void
}): () => void {
  const eventSource = new EventSource('/api/board/events', {
    withCredentials: true,
  })
  const handleVersion = (event: MessageEvent<string>) => {
    try {
      const payload = JSON.parse(event.data) as { version?: unknown }
      if (
        typeof payload.version === 'number' &&
        Number.isSafeInteger(payload.version) &&
        payload.version >= 1
      ) {
        callbacks.onVersion(payload.version)
      }
    } catch {
      // Ignore malformed events and wait for the next authoritative version.
    }
  }

  eventSource.addEventListener('ready', handleVersion as EventListener)
  eventSource.addEventListener('board-updated', handleVersion as EventListener)
  eventSource.addEventListener('error', callbacks.onConnectionError)
  return () => eventSource.close()
}

export async function createTask(input: {
  expectedVersion: number
  columnId: string
  title: string
  details: string
}): Promise<FamilyBoard> {
  return (
    await request<BoardPayload>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  ).board
}

export async function editTask(
  taskId: string,
  input: { expectedVersion: number; title: string; details: string },
): Promise<FamilyBoard> {
  return (
    await request<BoardPayload>(`/api/tasks/${encodeURIComponent(taskId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    })
  ).board
}

export async function deleteTask(
  taskId: string,
  expectedVersion: number,
): Promise<FamilyBoard> {
  return (
    await request<BoardPayload>(`/api/tasks/${encodeURIComponent(taskId)}`, {
      method: 'DELETE',
      body: JSON.stringify({ expectedVersion }),
    })
  ).board
}

export async function moveTask(
  taskId: string,
  input: {
    expectedVersion: number
    targetColumnId: string
    targetIndex: number
  },
): Promise<FamilyBoard> {
  return (
    await request<BoardPayload>(
      `/api/tasks/${encodeURIComponent(taskId)}/move`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    )
  ).board
}

export async function renameColumn(
  columnId: string,
  input: { expectedVersion: number; name: string },
): Promise<FamilyBoard> {
  return (
    await request<BoardPayload>(`/api/columns/${encodeURIComponent(columnId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    })
  ).board
}
