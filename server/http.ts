import http from 'node:http'
import https from 'node:https'
import type { ProviderKind } from '../shared/types'

export interface HttpOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  token?: string
  provider: ProviderKind
  insecureTls?: boolean
  body?: unknown
  headers?: Record<string, string>
  timeoutMs?: number
}

export interface HttpResponse<T> {
  data: T
  status: number
  headers: Headers
}

export class ForgeHttpError extends Error {
  status: number
  body?: unknown
  rateLimitReset?: Date

  constructor(message: string, status: number, body?: unknown, rateLimitReset?: Date) {
    super(message)
    this.name = 'ForgeHttpError'
    this.status = status
    this.body = body
    this.rateLimitReset = rateLimitReset
  }
}

/** Shared agent for self-signed HTTPS. Only used for insecure accounts. */
const insecureAgent = new https.Agent({ rejectUnauthorized: false })

const authHeader = (provider: ProviderKind, token?: string): Record<string, string> => {
  if (!token) return {}
  if (provider === 'gitlab') return { 'PRIVATE-TOKEN': token }
  return {
    Authorization: provider === 'github' ? `Bearer ${token}` : `token ${token}`,
  }
}

const parseRateLimitReset = (headers: Headers): Date | undefined => {
  const retryAfter = headers.get('retry-after')
  if (retryAfter) {
    const seconds = Number(retryAfter)
    if (Number.isFinite(seconds)) return new Date(Date.now() + seconds * 1000)
  }
  const reset = headers.get('x-ratelimit-reset') ?? headers.get('ratelimit-reset')
  if (reset) {
    const epoch = Number(reset)
    if (Number.isFinite(epoch)) return new Date(epoch * 1000)
  }
  return undefined
}

const errorMessage = (status: number, body: unknown): string => {
  if (body && typeof body === 'object') {
    const record = body as Record<string, unknown>
    const candidate = record.message ?? record.error ?? record.errors
    if (typeof candidate === 'string' && candidate.trim()) return candidate
  }
  if (typeof body === 'string' && body.trim()) return body.slice(0, 200)
  return `HTTP ${status}`
}

interface RawResponse {
  status: number
  headers: Headers
  text: string
  buffer: Buffer
}

/**
 * Minimal request over node:https with a permissive agent. Used only when an
 * account opts into self-signed certificates (global fetch cannot do that
 * without an external undici dependency, which does not survive bundling).
 */
const insecureRequest = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; timeoutMs: number },
): Promise<RawResponse> =>
  new Promise((resolve, reject) => {
    const parsed = new URL(url)
    const transport = parsed.protocol === 'http:' ? http : https
    const request = transport.request(
      parsed,
      {
        method: init.method,
        headers: init.headers,
        agent: parsed.protocol === 'https:' ? insecureAgent : undefined,
        timeout: init.timeoutMs,
      },
      (response) => {
        const chunks: Buffer[] = []
        response.on('data', (chunk: Buffer) => chunks.push(chunk))
        response.on('end', () => {
          const headers = new Headers()
          for (const [key, value] of Object.entries(response.headers)) {
            if (Array.isArray(value)) value.forEach((entry) => headers.append(key, entry))
            else if (value !== undefined) headers.set(key, value)
          }
          const buffer = Buffer.concat(chunks)
          resolve({
            status: response.statusCode ?? 0,
            headers,
            text: buffer.toString('utf8'),
            buffer,
          })
        })
      },
    )
    request.on('error', reject)
    request.on('timeout', () => request.destroy(new Error('Request timed out')))
    if (init.body) request.write(init.body)
    request.end()
  })

export async function forgeRequest<T>(url: string, options: HttpOptions): Promise<T> {
  const response = await forgeRequestFull<T>(url, options)
  return response.data
}

export async function forgeRequestFull<T>(url: string, options: HttpOptions): Promise<HttpResponse<T>> {
  const { method = 'GET', token, provider, insecureTls, body, headers = {}, timeoutMs = 20000 } = options
  const requestHeaders: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'ForgeDeck/0.1 (+DeskThing app)',
    ...authHeader(provider, token),
    ...headers,
  }
  if (body !== undefined) requestHeaders['Content-Type'] = 'application/json'
  const serializedBody = body === undefined ? undefined : JSON.stringify(body)

  let status: number
  let responseHeaders: Headers
  let text: string
  try {
    if (insecureTls && url.startsWith('https:')) {
      const raw = await insecureRequest(url, {
        method,
        headers: requestHeaders,
        body: serializedBody,
        timeoutMs,
      })
      status = raw.status
      responseHeaders = raw.headers
      text = raw.text
    } else {
      const response = await fetch(url, {
        method,
        headers: requestHeaders,
        body: serializedBody,
        signal: AbortSignal.timeout(timeoutMs),
      })
      status = response.status
      responseHeaders = response.headers
      text = await response.text()
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new ForgeHttpError(`Could not reach ${new URL(url).host}: ${message}`, 0)
  }

  let parsed: unknown = undefined
  if (text) {
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = text
    }
  }

  if (status < 200 || status >= 300) {
    const reset = parseRateLimitReset(responseHeaders)
    const limited = status === 429 || (status === 403 && responseHeaders.get('x-ratelimit-remaining') === '0')
    const suffix = limited && reset ? ` (rate limit resets ${reset.toLocaleTimeString()})` : ''
    throw new ForgeHttpError(`${errorMessage(status, parsed)}${suffix}`, status, parsed, reset)
  }

  return { data: parsed as T, status, headers: responseHeaders }
}

/** Extracts the "next" page URL from a GitHub Link header. */
export const nextLink = (headers: Headers): string | undefined => {
  const link = headers.get('link')
  if (!link) return undefined
  const match = link.match(/<([^>]+)>;\s*rel="next"/)
  return match?.[1]
}

const MAX_IMAGE_BYTES = 512 * 1024

/**
 * Downloads an image and returns it as a data URL. The Car Thing can only
 * reach the DeskThing host (ADB reverse), so remote avatars must travel with
 * the profile data instead of being hot-linked.
 */
export async function fetchAsDataUrl(url: string, options: { insecureTls?: boolean } = {}): Promise<string | undefined> {
  const headers = { Accept: 'image/*', 'User-Agent': 'ForgeDeck/0.1 (+DeskThing app)' }
  try {
    let buffer: Buffer
    let contentType: string | undefined
    if (options.insecureTls && url.startsWith('https:')) {
      const raw = await insecureRequest(url, { method: 'GET', headers, timeoutMs: 15000 })
      if (raw.status < 200 || raw.status >= 300) return undefined
      buffer = raw.buffer
      contentType = raw.headers.get('content-type') ?? undefined
    } else {
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(15000) })
      if (!response.ok) return undefined
      buffer = Buffer.from(await response.arrayBuffer())
      contentType = response.headers.get('content-type') ?? undefined
    }
    if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) return undefined
    const mime = contentType?.startsWith('image/') ? contentType.split(';')[0].trim() : 'image/png'
    return `data:${mime};base64,${buffer.toString('base64')}`
  } catch (error) {
    console.warn('[ForgeDeck] could not download image:', url, error)
    return undefined
  }
}
