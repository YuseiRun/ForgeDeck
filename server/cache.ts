export interface CacheEntry<T> {
  value: T
  expires: number
}

/** Small TTL cache used to keep forge API traffic down. */
export class TtlCache {
  private entries = new Map<string, CacheEntry<unknown>>()

  get<T>(key: string): T | undefined {
    const entry = this.entries.get(key)
    if (!entry) return undefined
    if (entry.expires < Date.now()) {
      this.entries.delete(key)
      return undefined
    }
    return entry.value as T
  }

  set<T>(key: string, value: T, ttlMs: number): void {
    this.entries.set(key, { value, expires: Date.now() + ttlMs })
  }

  delete(key: string): void {
    this.entries.delete(key)
  }

  deletePrefix(prefix: string): void {
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix)) this.entries.delete(key)
    }
  }

  clear(): void {
    this.entries.clear()
  }
}

/**
 * Runs async work sequentially per key. Forge calls for one profile are
 * serialized so a slow instance cannot stampede itself, while different
 * profiles still run in parallel.
 */
export class KeyedQueue {
  private tails = new Map<string, Promise<unknown>>()

  run<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve()
    const next = previous.catch(() => undefined).then(task)
    this.tails.set(key, next)
    return next.finally(() => {
      if (this.tails.get(key) === next) this.tails.delete(key)
    })
  }
}
