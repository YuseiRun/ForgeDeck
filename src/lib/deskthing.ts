import { DeskThing } from '@deskthing/client'
import type { SocketData } from '@deskthing/types'
import type { RequestName, ServerMessage, UpdateMessage } from '../../shared/types'



interface Pending {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

const pending = new Map<string, Pending>()
let counter = 0
let listening = false

const ensureListener = (): void => {
  if (listening) return
  listening = true
  DeskThing.on('response', (message: SocketData) => {
    const id = message.request
    if (!id) return
    const entry = pending.get(id)
    if (!entry) return
    pending.delete(id)
    clearTimeout(entry.timer)
    const payload = message.payload as { ok?: boolean; data?: unknown; error?: string } | undefined
    if (payload?.ok) entry.resolve(payload.data)
    else entry.reject(new Error(payload?.error ?? 'Unknown DeskThing error'))
  })
}

export const request = <T>(type: 'get' | 'set', name: RequestName, payload?: unknown): Promise<T> => {
  ensureListener()
  const requestId = `${type}:${name}:${++counter}`
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(requestId)
      reject(new Error(`DeskThing did not answer "${name}" (timeout)`))
    }, type === 'get' ? 60_000 : 20_000)
    pending.set(requestId, { resolve: resolve as (value: unknown) => void, reject, timer })
    const messagePayload =
      payload && typeof payload === 'object' ? { ...(payload as Record<string, unknown>), __requestId: requestId } : { __requestId: requestId }
    DeskThing.send({ type, request: name, payload: messagePayload })
  })
}

/** Subscribe to server pushes. Returns an unsubscribe function. */
export const onMessage = <T>(type: ServerMessage['type'] | string, callback: (payload: T) => void): (() => void) =>
  DeskThing.on(type, (message: SocketData) => callback(message.payload as T))

export const onUpdate = (callback: (message: UpdateMessage) => void): (() => void) =>
  DeskThing.on('update', (message: SocketData) => callback(message as unknown as UpdateMessage))
