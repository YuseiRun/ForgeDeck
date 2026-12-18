/**
 * Optional OS keyring support. The native module is loaded dynamically so the
 * app still works (with file storage) on platforms where it is unavailable,
 * e.g. some ARM builds of the Car Thing.
 */
import { KEYRING_SERVICE } from './constants'

interface KeyringEntry {
  getPassword(): string | null
  setPassword(password: string): void
  deleteCredential(): boolean
}

type KeyringEntryCtor = new (service: string, username: string) => KeyringEntry

let entryCtor: KeyringEntryCtor | null | undefined

const loadKeyring = async (): Promise<KeyringEntryCtor | null> => {
  if (entryCtor !== undefined) return entryCtor
  try {
    // Variable specifier keeps esbuild from trying to bundle the native module.
    const moduleName = ['@napi-rs', 'keyring'].join('/')
    const mod = (await import(moduleName)) as { Entry?: KeyringEntryCtor }
    entryCtor = mod.Entry ?? null
  } catch (error) {
    console.warn('[ForgeDeck] OS keyring not available, falling back to file storage:', error)
    entryCtor = null
  }
  return entryCtor
}

export const isKeyringAvailable = async (): Promise<boolean> => (await loadKeyring()) !== null

export const keyringGet = async (accountId: string): Promise<string | undefined> => {
  const Ctor = await loadKeyring()
  if (!Ctor) return undefined
  try {
    return new Ctor(KEYRING_SERVICE, accountId).getPassword() ?? undefined
  } catch (error) {
    console.warn('[ForgeDeck] keyring read failed:', error)
    return undefined
  }
}

export const keyringSet = async (accountId: string, token: string): Promise<boolean> => {
  const Ctor = await loadKeyring()
  if (!Ctor) return false
  try {
    new Ctor(KEYRING_SERVICE, accountId).setPassword(token)
    return true
  } catch (error) {
    console.warn('[ForgeDeck] keyring write failed:', error)
    return false
  }
}

export const keyringDelete = async (accountId: string): Promise<void> => {
  const Ctor = await loadKeyring()
  if (!Ctor) return
  try {
    new Ctor(KEYRING_SERVICE, accountId).deleteCredential()
  } catch {
    // No entry is fine.
  }
}
