import { DeskThing } from '@deskthing/server'
import type { ForgeProfile, NotificationItem, ProfileDraft, ProviderKind } from '../shared/types'
import { COLOR_PALETTE, PROVIDER_META } from './constants'
import { isKeyringAvailable, keyringDelete, keyringGet, keyringSet } from './secrets'

export type SecretMode = 'file' | 'keyring'

interface PersistedState {
  version: number
  profiles: ForgeProfile[]
  activeProfileId: string
  tokens?: Record<string, string>
  /** Copy of the shared avatar image (data URL), kept even if the source file moves. */
  globalAvatar?: string
  /** Locally generated notifications (pipeline failures). */
  ciNotifications?: NotificationItem[]
  /** Keys of pipeline runs already notified about. */
  notifiedRuns?: string[]
}

const STATE_VERSION = 1

const nowIso = () => new Date().toISOString()

const luminance = (hex: string): number => {
  const match = hex.replace('#', '').match(/^([0-9a-f]{6})$/i)
  if (!match) return 0
  const value = match[1]
  const r = parseInt(value.slice(0, 2), 16)
  const g = parseInt(value.slice(2, 4), 16)
  const b = parseInt(value.slice(4, 6), 16)
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255
}

/** Black or white text for a given background. */
export const defaultSecondaryColor = (primary: string): string => (luminance(primary) > 0.6 ? '#0b0d10' : '#ffffff')

export const normalizeServerUrl = (raw: string, provider: ProviderKind): string => {
  const fallback = PROVIDER_META[provider].defaultServerUrl
  let value = (raw || fallback).trim()
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`
  return value.replace(/\/+$/, '')
}

const hostOf = (url: string): string => {
  try {
    const parsed = new URL(url)
    return parsed.host.toLowerCase()
  } catch {
    return ''
  }
}

export class ProfileStore {
  private state: PersistedState = {
    version: STATE_VERSION,
    profiles: [],
    activeProfileId: 'all',
    tokens: {},
  }
  private loaded = false
  private secretMode: SecretMode = 'file'
  private keyringUsable = false

  async load(): Promise<void> {
    let saved: Partial<PersistedState> | null = null
    // The DeskThing channel can be slow right after install/restart; the SDK
    // gives up after 500ms per attempt, so retry a few times.
    for (let attempt = 0; attempt < 4 && !saved; attempt += 1) {
      saved = (await DeskThing.getData()) as Partial<PersistedState> | null
      if (!saved && attempt < 3) await new Promise((resolve) => setTimeout(resolve, 400))
    }
    if (saved) {
      this.state = {
        version: typeof saved.version === 'number' ? saved.version : STATE_VERSION,
        profiles: Array.isArray(saved.profiles) ? saved.profiles.map((profile) => this.normalizeProfile(profile)) : [],
        activeProfileId: typeof saved.activeProfileId === 'string' ? saved.activeProfileId : 'all',
        tokens: saved.tokens && typeof saved.tokens === 'object' ? { ...saved.tokens } : {},
        globalAvatar: typeof saved.globalAvatar === 'string' ? saved.globalAvatar : undefined,
        ciNotifications: Array.isArray(saved.ciNotifications) ? saved.ciNotifications : [],
        notifiedRuns: Array.isArray(saved.notifiedRuns) ? saved.notifiedRuns : [],
      }
      // Derive the token flag for data saved before it existed.
      this.state.profiles = this.state.profiles.map((profile) => ({
        ...profile,
        hasToken: profile.hasToken ?? Boolean(this.state.tokens?.[profile.id]),
      }))
    }
    this.loaded = true
  }

  /** Fills in the dual-color fields for data saved by older versions. */
  private normalizeProfile(raw: ForgeProfile & { color?: string }): ForgeProfile {
    const primaryColor = raw.primaryColor || raw.color || PROVIDER_META[raw.provider]?.primaryColor || '#6e40c9'
    return {
      ...raw,
      primaryColor,
      secondaryColor: raw.secondaryColor || defaultSecondaryColor(primaryColor),
    }
  }

  /** First palette color that no other profile uses, so accounts look distinct. */
  nextPrimaryColor(excludeId?: string): string {
    this.ensureLoaded()
    const used = new Set(
      this.state.profiles.filter((profile) => profile.id !== excludeId).map((profile) => profile.primaryColor.toLowerCase()),
    )
    const free = COLOR_PALETTE.find((color) => !used.has(color.toLowerCase()))
    if (free) return free
    return COLOR_PALETTE[this.state.profiles.length % COLOR_PALETTE.length]
  }

  findPrimaryColorOwner(profileId: string | undefined, primaryColor: string): ForgeProfile | undefined {
    this.ensureLoaded()
    const needle = primaryColor.toLowerCase()
    return this.state.profiles.find((profile) => profile.id !== profileId && profile.primaryColor.toLowerCase() === needle)
  }

  private ensureLoaded(): void {
    if (!this.loaded) throw new Error('ProfileStore used before load()')
  }

  private persist(): void {
    DeskThing.saveData({
      version: this.state.version,
      profiles: this.state.profiles,
      activeProfileId: this.state.activeProfileId,
      tokens: this.state.tokens ?? {},
      globalAvatar: this.state.globalAvatar,
      ciNotifications: this.state.ciNotifications ?? [],
      notifiedRuns: this.state.notifiedRuns ?? [],
    })
  }

  getProfiles(): ForgeProfile[] {
    this.ensureLoaded()
    return this.state.profiles.map((profile) => ({ ...profile }))
  }

  getProfile(id: string): ForgeProfile | undefined {
    this.ensureLoaded()
    const profile = this.state.profiles.find((entry) => entry.id === id)
    return profile ? { ...profile } : undefined
  }

  getActiveProfileId(): string {
    this.ensureLoaded()
    return this.state.activeProfileId
  }

  getGlobalAvatar(): string | undefined {
    this.ensureLoaded()
    return this.state.globalAvatar
  }

  setGlobalAvatar(dataUrl: string | undefined): void {
    this.ensureLoaded()
    this.state.globalAvatar = dataUrl
    this.persist()
  }

  getCiNotifications(): NotificationItem[] {
    this.ensureLoaded()
    return [...(this.state.ciNotifications ?? [])]
  }

  addCiNotifications(items: NotificationItem[]): void {
    this.ensureLoaded()
    const existing = this.state.ciNotifications ?? []
    const ids = new Set(existing.map((item) => item.id))
    const merged = [...items.filter((item) => !ids.has(item.id)), ...existing].slice(0, 50)
    this.state.ciNotifications = merged
    this.persist()
  }

  markCiNotificationRead(id: string): void {
    this.ensureLoaded()
    this.state.ciNotifications = (this.state.ciNotifications ?? []).map((item) =>
      item.id === id ? { ...item, unread: false } : item,
    )
    this.persist()
  }

  markAllCiNotificationsRead(): void {
    this.ensureLoaded()
    this.state.ciNotifications = (this.state.ciNotifications ?? []).map((item) => ({ ...item, unread: false }))
    this.persist()
  }

  getNotifiedRuns(): string[] {
    this.ensureLoaded()
    return [...(this.state.notifiedRuns ?? [])]
  }

  markRunsNotified(keys: string[]): void {
    this.ensureLoaded()
    const merged = [...new Set([...(this.state.notifiedRuns ?? []), ...keys])]
    this.state.notifiedRuns = merged.slice(-500)
    this.persist()
  }

  setActiveProfileId(id: string): void {
    this.ensureLoaded()
    this.state.activeProfileId = id
    this.persist()
  }

  async setSecretMode(mode: SecretMode): Promise<SecretMode> {
    if (mode === this.secretMode) return this.secretMode
    if (mode === 'keyring') {
      this.keyringUsable = await isKeyringAvailable()
      if (!this.keyringUsable) return this.secretMode
      // Migrate tokens out of the plain file.
      for (const [profileId, token] of Object.entries(this.state.tokens ?? {})) {
        await keyringSet(profileId, token)
      }
      this.state.tokens = {}
      this.secretMode = 'keyring'
      this.persist()
      return this.secretMode
    }

    // keyring -> file: copy what we can back into the app data.
    for (const profile of this.state.profiles) {
      const token = await keyringGet(profile.id)
      if (token) {
        this.state.tokens = { ...(this.state.tokens ?? {}), [profile.id]: token }
      }
    }
    this.secretMode = 'file'
    this.persist()
    return this.secretMode
  }

  getSecretMode(): SecretMode {
    return this.secretMode
  }

  async getToken(profileId: string): Promise<string | undefined> {
    this.ensureLoaded()
    if (this.secretMode === 'keyring') return keyringGet(profileId)
    return this.state.tokens?.[profileId]
  }

  async setToken(profileId: string, token: string): Promise<void> {
    this.ensureLoaded()
    if (!token) return
    if (this.secretMode === 'keyring') {
      const saved = await keyringSet(profileId, token)
      if (saved) {
        this.markToken(profileId, true)
        return
      }
      // fall through to file storage if the keyring write failed
    }
    this.state.tokens = { ...(this.state.tokens ?? {}), [profileId]: token }
    this.markToken(profileId, true)
  }

  private markToken(profileId: string, hasToken: boolean): void {
    this.state.profiles = this.state.profiles.map((profile) =>
      profile.id === profileId ? { ...profile, hasToken } : profile,
    )
    this.persist()
  }

  async removeToken(profileId: string): Promise<void> {
    this.ensureLoaded()
    await keyringDelete(profileId)
    if (this.state.tokens?.[profileId]) {
      const next = { ...this.state.tokens }
      delete next[profileId]
      this.state.tokens = next
    }
    this.markToken(profileId, false)
  }

  async upsertProfile(draft: ProfileDraft, token?: string): Promise<ForgeProfile> {
    this.ensureLoaded()
    const provider = draft.provider
    const existing = draft.id ? this.state.profiles.find((entry) => entry.id === draft.id) : undefined
    const serverUrl = normalizeServerUrl(draft.serverUrl, provider)
    const primaryColor =
      draft.primaryColor || existing?.primaryColor || PROVIDER_META[provider]?.primaryColor || this.nextPrimaryColor(existing?.id)
    const secondaryColor = draft.secondaryColor || existing?.secondaryColor || defaultSecondaryColor(primaryColor)

    const profile: ForgeProfile = {
      id: existing?.id ?? crypto.randomUUID(),
      label: draft.label.trim() || PROVIDER_META[provider].label,
      provider,
      serverUrl,
      apiUrl: draft.apiUrl?.trim() || undefined,
      username: existing?.username,
      displayName: existing?.displayName,
      avatarUrl: existing?.avatarUrl,
      primaryColor,
      secondaryColor,
      enabled: draft.enabled ?? existing?.enabled ?? true,
      insecureTls: draft.insecureTls ?? existing?.insecureTls ?? false,
      sshKeyPath: draft.sshKeyPath?.trim() || undefined,
      createdAt: existing?.createdAt ?? nowIso(),
      updatedAt: nowIso(),
    }

    this.state.profiles = existing
      ? this.state.profiles.map((entry) => (entry.id === profile.id ? profile : entry))
      : [...this.state.profiles, profile]

    if (token) await this.setToken(profile.id, token)
    this.persist()
    return { ...profile }
  }

  async patchProfile(id: string, patch: Partial<ForgeProfile>): Promise<ForgeProfile | undefined> {
    this.ensureLoaded()
    const existing = this.state.profiles.find((entry) => entry.id === id)
    if (!existing) return undefined
    const updated: ForgeProfile = {
      ...existing,
      ...patch,
      id: existing.id,
      serverUrl: patch.serverUrl ? normalizeServerUrl(patch.serverUrl, existing.provider) : existing.serverUrl,
      updatedAt: nowIso(),
    }
    this.state.profiles = this.state.profiles.map((entry) => (entry.id === id ? updated : entry))
    this.persist()
    return { ...updated }
  }

  async removeProfile(id: string): Promise<void> {
    this.ensureLoaded()
    this.state.profiles = this.state.profiles.filter((entry) => entry.id !== id)
    if (this.state.activeProfileId === id) this.state.activeProfileId = 'all'
    await this.removeToken(id)
    this.persist()
  }

  reorder(ids: string[]): ForgeProfile[] {
    this.ensureLoaded()
    const rank = new Map(ids.map((id, index) => [id, index]))
    this.state.profiles = [...this.state.profiles].sort(
      (a, b) => (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER),
    )
    this.persist()
    return this.getProfiles()
  }

  findProfileByHost(host: string): ForgeProfile | undefined {
    this.ensureLoaded()
    const needle = host.toLowerCase()
    return this.state.profiles.find((profile) => {
      const profileHost = hostOf(profile.serverUrl)
      if (!profileHost) return false
      if (needle === profileHost) return true
      // github.com also matches the api.github.com API host
      return profile.provider === 'github' && (needle === 'github.com' || needle === 'api.github.com') && profileHost === 'github.com'
    })
  }
}
