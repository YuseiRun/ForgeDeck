import type {
  DataBundle,
  ForgeProfile,
  ForgeUserProfile,
  IssueDetail,
  IssueSummary,
  NotificationItem,
  PipelineRun,
  ProfileDraft,
  ProfileError,
  PullDetail,
  PullSummary,
  RepoSummary,
  RepoTarget,
} from '../shared/types'
import { KeyedQueue, TtlCache } from './cache'
import { ForgeHttpError } from './http'
import { fetchAsDataUrl } from './http'
import { createAdapter } from './providers/index'
import type { ForgeAdapter } from './providers/types'
import type { ProfileStore } from './store'

const describeError = (error: unknown): string => {
  if (error instanceof ForgeHttpError) {
    if (error.status === 401 || error.status === 403) {
      const limited = /rate limit/i.test(error.message)
      if (limited) return error.message
      return `Authentication failed (${error.status}). Check the access token and its scopes.`
    }
    if (error.status === 404) return 'Not found on this forge (404).'
    if (error.status === 0) return error.message
    return error.message
  }
  return error instanceof Error ? error.message : String(error)
}

const profileKey = (profile: ForgeProfile): string => {
  try {
    return new URL(profile.serverUrl).host.toLowerCase()
  } catch {
    return profile.serverUrl.toLowerCase()
  }
}

export class ForgeService {
  private cache = new TtlCache()
  private queue = new KeyedQueue()
  private ttlMs = 5 * 60 * 1000

  constructor(private store: ProfileStore) {}

  setTtlMinutes(minutes: number): void {
    this.ttlMs = Math.max(1, minutes) * 60 * 1000
  }

  private activeProfiles(ids?: string[]): ForgeProfile[] {
    const all = this.store.getProfiles().filter((profile) => profile.enabled)
    if (!ids || ids.length === 0) return all
    const wanted = new Set(ids)
    return all.filter((profile) => wanted.has(profile.id))
  }

  private async adapterFor(profile: ForgeProfile): Promise<ForgeAdapter> {
    const token = await this.store.getToken(profile.id)
    return createAdapter(profile, token)
  }

  private async cached<T>(profile: ForgeProfile, cacheKey: string, loader: () => Promise<T>): Promise<{ value?: T; error?: ProfileError }> {
    const key = `${profile.id}:${cacheKey}`
    const hit = this.cache.get<T>(key)
    if (hit !== undefined) return { value: hit }
    try {
      const value = await this.queue.run(profile.id, loader)
      this.cache.set(key, value, this.ttlMs)
      return { value }
    } catch (error) {
      console.warn(`[ForgeDeck] ${profile.label} (${cacheKey}) failed:`, error)
      return { error: { profileId: profile.id, label: profile.label, message: describeError(error) } }
    }
  }

  private async aggregate<T>(
    profiles: ForgeProfile[],
    cacheKey: string,
    loader: (adapter: ForgeAdapter) => Promise<T[]>,
  ): Promise<DataBundle<T>> {
    const results = await Promise.all(
      profiles.map(async (profile) => {
        const adapter = await this.adapterFor(profile)
        return this.cached(profile, cacheKey, () => loader(adapter))
      }),
    )
    return {
      items: results.flatMap((result) => result.value ?? []),
      errors: results.map((result) => result.error).filter((error): error is ProfileError => Boolean(error)),
    }
  }

  private dedupeRepos(repos: RepoSummary[]): RepoSummary[] {
    const profiles = new Map(this.store.getProfiles().map((profile) => [profile.id, profile]))
    const seen = new Set<string>()
    const unique: RepoSummary[] = []
    for (const repo of repos) {
      const profile = profiles.get(repo.profileId)
      const key = `${profile ? profileKey(profile) : repo.profileId}:${repo.fullName.toLowerCase()}`
      if (seen.has(key)) continue
      seen.add(key)
      unique.push(repo)
    }
    return unique
  }

  async getRepos(profileIds?: string[]): Promise<DataBundle<RepoSummary>> {
    const bundle = await this.aggregate(this.activeProfiles(profileIds), 'repos', (adapter) => adapter.listRepos())
    bundle.items = this.dedupeRepos(bundle.items).sort((a, b) =>
      (b.pushedAt ?? b.updatedAt ?? '').localeCompare(a.pushedAt ?? a.updatedAt ?? ''),
    )
    return bundle
  }

  async getStarred(profileIds?: string[]): Promise<DataBundle<RepoSummary>> {
    const bundle = await this.aggregate(this.activeProfiles(profileIds), 'starred', (adapter) => adapter.listStarred())
    bundle.items = this.dedupeRepos(bundle.items)
    return bundle
  }

  async getIssues(profileIds?: string[], repo?: RepoTarget): Promise<DataBundle<IssueSummary>> {
    const profiles = this.activeProfiles(repo ? [repo.profileId] : profileIds)
    const cacheKey = repo ? `issues:${repo.fullName}` : 'issues'
    const bundle = await this.aggregate(profiles, cacheKey, (adapter) => adapter.listIssues(repo?.fullName))
    bundle.items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    return bundle
  }

  async getPulls(profileIds?: string[], repo?: RepoTarget): Promise<DataBundle<PullSummary>> {
    const profiles = this.activeProfiles(repo ? [repo.profileId] : profileIds)
    const cacheKey = repo ? `pulls:${repo.fullName}` : 'pulls'
    const bundle = await this.aggregate(profiles, cacheKey, (adapter) => adapter.listPulls(repo?.fullName))
    bundle.items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    return bundle
  }

  async getNotifications(profileIds?: string[]): Promise<DataBundle<NotificationItem>> {
    const bundle = await this.aggregate(this.activeProfiles(profileIds), 'notifications', (adapter) =>
      adapter.listNotifications(),
    )
    bundle.items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    return bundle
  }

  async getPipelines(profileId: string, repoFullName?: string): Promise<DataBundle<PipelineRun>> {
    const profiles = this.activeProfiles([profileId])
    if (repoFullName) {
      const bundle = await this.aggregate(profiles, `pipelines:${repoFullName}`, (adapter) => adapter.listPipelines(repoFullName))
      bundle.items.sort((a, b) => (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt))
      return bundle
    }
    // Across the most recently pushed repositories of this account.
    const repoBundle = await this.getRepos([profileId])
    const repos = repoBundle.items.filter((repo) => !repo.archived).slice(0, 8)
    const results = await Promise.all(
      repos.map((repo) =>
        this.aggregate(profiles, `pipelines:${repo.fullName}`, (adapter) => adapter.listPipelines(repo.fullName)),
      ),
    )
    const items = results
      .flatMap((result) => result.items)
      .sort((a, b) => (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt))
      .slice(0, 40)
    return { items, errors: [...repoBundle.errors, ...results.flatMap((result) => result.errors)] }
  }

  async getRepoDetail(profileId: string, fullName: string): Promise<RepoSummary | undefined> {
    const profile = this.store.getProfile(profileId)
    if (!profile) throw new Error('Unknown profile')
    const adapter = await this.adapterFor(profile)
    const result = await this.cached(profile, `repo:${fullName}`, () => adapter.getRepo(fullName))
    if (result.error) throw new Error(result.error.message)
    return result.value
  }

  async getIssueDetail(profileId: string, fullName: string, number: number): Promise<IssueDetail | undefined> {
    const profile = this.store.getProfile(profileId)
    if (!profile) throw new Error('Unknown profile')
    const adapter = await this.adapterFor(profile)
    const result = await this.cached(profile, `issue:${fullName}:${number}`, () => adapter.getIssue(fullName, number))
    if (result.error) throw new Error(result.error.message)
    return result.value
  }

  async getPullDetail(profileId: string, fullName: string, number: number): Promise<PullDetail | undefined> {
    const profile = this.store.getProfile(profileId)
    if (!profile) throw new Error('Unknown profile')
    const adapter = await this.adapterFor(profile)
    const result = await this.cached(profile, `pull:${fullName}:${number}`, () => adapter.getPull(fullName, number))
    if (result.error) throw new Error(result.error.message)
    return result.value
  }

  async getProfileInfo(profileId: string): Promise<ForgeUserProfile | undefined> {
    const profile = this.store.getProfile(profileId)
    if (!profile) throw new Error('Unknown profile')
    const adapter = await this.adapterFor(profile)
    const result = await this.cached(profile, 'profile-info', () => adapter.getProfile())
    if (result.error) throw new Error(result.error.message)
    const info = result.value
    if (info) {
      const avatarUrl =
        info.avatarUrl && !/^(https?:|data:)/i.test(info.avatarUrl)
          ? new URL(info.avatarUrl, profile.serverUrl).toString()
          : info.avatarUrl
      const avatarData = avatarUrl ? await fetchAsDataUrl(avatarUrl, { insecureTls: profile.insecureTls }) : undefined
      if (avatarUrl || info.login) {
        await this.store.patchProfile(profileId, {
          avatarUrl,
          ...(avatarData ? { avatarData } : {}),
          username: info.login,
          displayName: info.name,
        })
      }
      return { ...info, avatarUrl }
    }
    return info
  }

  async testProfile(
    draft: ProfileDraft,
    storedToken?: string,
  ): Promise<{ ok: boolean; login?: string; name?: string; avatarUrl?: string; error?: string }> {
    const provider = draft.provider
    const profile: ForgeProfile = {
      id: draft.id ?? 'draft',
      label: draft.label || 'Test',
      provider,
      serverUrl: draft.serverUrl,
      apiUrl: draft.apiUrl,
      primaryColor: draft.primaryColor,
      secondaryColor: draft.secondaryColor,
      enabled: true,
      insecureTls: draft.insecureTls ?? false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    const token = draft.token || storedToken
    try {
      const adapter = createAdapter(profile, token)
      const info = await adapter.getProfile()
      return { ok: true, login: info.login, name: info.name, avatarUrl: info.avatarUrl }
    } catch (error) {
      return { ok: false, error: describeError(error) }
    }
  }

  private invalidate(profileId: string): void {
    this.cache.deletePrefix(`${profileId}:`)
  }

  async comment(profileId: string, fullName: string, number: number, body: string, kind: 'issue' | 'pull' = 'issue'): Promise<void> {
    const profile = this.store.getProfile(profileId)
    if (!profile) throw new Error('Unknown profile')
    const adapter = await this.adapterFor(profile)
    await adapter.commentIssue(fullName, number, body, kind)
    this.invalidate(profileId)
  }

  async setIssueState(
    profileId: string,
    fullName: string,
    number: number,
    state: 'open' | 'closed',
    kind: 'issue' | 'pull' = 'issue',
  ): Promise<void> {
    const profile = this.store.getProfile(profileId)
    if (!profile) throw new Error('Unknown profile')
    const adapter = await this.adapterFor(profile)
    await adapter.setIssueState(fullName, number, state, kind)
    this.invalidate(profileId)
  }

  async markNotificationRead(profileId: string, id: string): Promise<void> {
    const profile = this.store.getProfile(profileId)
    if (!profile) throw new Error('Unknown profile')
    const adapter = await this.adapterFor(profile)
    await adapter.markNotificationRead(id)
    this.invalidate(profileId)
  }

  /** Marks every unread forge notification as read, across accounts. */
  async markAllNotificationsRead(): Promise<void> {
    const bundle = await this.getNotifications()
    for (const item of bundle.items) {
      if (!item.unread) continue
      const profile = this.store.getProfile(item.profileId)
      if (!profile) continue
      try {
        const adapter = await this.adapterFor(profile)
        await adapter.markNotificationRead(item.id)
      } catch (error) {
        console.warn(`[ForgeDeck] could not mark ${item.id} read:`, error)
      }
    }
    this.refresh()
  }

  async setStarred(profileId: string, fullName: string, starred: boolean): Promise<void> {
    const profile = this.store.getProfile(profileId)
    if (!profile) throw new Error('Unknown profile')
    const adapter = await this.adapterFor(profile)
    await adapter.setStarred(fullName, starred)
    this.invalidate(profileId)
  }

  refresh(profileIds?: string[]): void {
    const ids = profileIds && profileIds.length > 0 ? profileIds : this.store.getProfiles().map((profile) => profile.id)
    ids.forEach((id) => this.invalidate(id))
  }
}
