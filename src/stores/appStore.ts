import { useSyncExternalStore } from 'react'
import type {
  AppPreferences,
  CurrentProject,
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
  TabId,
} from '../../shared/types'
import { onUpdate, request } from '../lib/deskthing'

export type HomeView =
  | { kind: 'profile'; profileId: string | 'all'; title: string }
  | { kind: 'repo'; profileId: string; repoFullName: string; title: string }
  | { kind: 'issue'; profileId: string; repoFullName: string; number: number; title: string }
  | { kind: 'pull'; profileId: string; repoFullName: string; number: number; title: string }

export type NotificationView = { kind: 'notification'; notification: NotificationItem }

export type AccountsView = { kind: 'editor'; profileId?: string }

export type View = HomeView | NotificationView | AccountsView

/** Per-tab navigation history with back and forward. */
export interface NavState {
  entries: View[]
  forward: View[]
}

export interface RepoData {
  issues?: IssueSummary[]
  pulls?: PullSummary[]
  pipelines?: PipelineRun[]
  loading?: boolean
  errors?: ProfileError[]
}

export interface AppState {
  ready: boolean
  profiles: ForgeProfile[]
  preferences: AppPreferences
  context: CurrentProject | null
  secretMode: 'file' | 'keyring'
  keyringAvailable: boolean
  tab: TabId
  stacks: Record<TabId, NavState>
  repos: RepoSummary[]
  issues: IssueSummary[]
  pulls: PullSummary[]
  notifications: NotificationItem[]
  pipelines: PipelineRun[]
  pipelinesKey: string
  repoData: Record<string, RepoData>
  issueDetails: Record<string, IssueDetail | undefined>
  pullDetails: Record<string, PullDetail | undefined>
  profileInfos: Record<string, ForgeUserProfile | undefined>
  errors: ProfileError[]
  loading: Record<string, boolean>
  /** UI scale in percent, adjustable in the app and in DeskThing settings. */
  zoom: number
  /** Background refresh and project detection are stopped. */
  paused: boolean
  toast: { text: string; tone: 'info' | 'error' | 'success' } | null
}

const emptyStacks = (): Record<TabId, NavState> => ({
  home: { entries: [], forward: [] },
  inbox: { entries: [], forward: [] },
  accounts: { entries: [], forward: [] },
  settings: { entries: [], forward: [] },
})

const defaultPreferences: AppPreferences = {
  defaultProfileId: '',
  openNotificationInBrowser: true,
  allPrimaryColor: '#334155',
  allSecondaryColor: '#ffffff',
  uiZoom: 100,
  hideTabLabels: true,
  paused: false,
}

const initialState: AppState = {
  ready: false,
  profiles: [],
  preferences: defaultPreferences,
  context: null,
  secretMode: 'file',
  keyringAvailable: false,
  tab: 'home',
  stacks: emptyStacks(),
  repos: [],
  issues: [],
  pulls: [],
  notifications: [],
  pipelines: [],
  pipelinesKey: '',
  repoData: {},
  issueDetails: {},
  pullDetails: {},
  profileInfos: {},
  errors: [],
  loading: {},
  zoom: 100,
  paused: false,
  toast: null,
}

type Listener = () => void

let state: AppState = initialState
const listeners = new Set<Listener>()

const getState = (): AppState => state
const subscribe = (listener: Listener): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const setState = (patch: Partial<AppState>): void => {
  state = { ...state, ...patch }
  listeners.forEach((listener) => listener())
}

export const useAppState = (): AppState => useSyncExternalStore(subscribe, getState, getState)

/** Non-hook accessor, handy for tests and imperative code. */
export const getAppState = (): AppState => getState()

export const currentView = (state: AppState): View | undefined => {
  const stack = state.stacks[state.tab]
  return stack.entries[stack.entries.length - 1]
}

export const canGoBack = (state: AppState): boolean => state.stacks[state.tab].entries.length > 0

export const canGoForward = (state: AppState): boolean => state.stacks[state.tab].forward.length > 0

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

let toastTimer: ReturnType<typeof setTimeout> | undefined
const toast = (text: string, tone: 'info' | 'error' | 'success' = 'info'): void => {
  if (toastTimer) clearTimeout(toastTimer)
  setState({ toast: { text, tone } })
  toastTimer = setTimeout(() => setState({ toast: null }), 4000)
}

const mergeErrors = (current: ProfileError[], incoming: ProfileError[]): ProfileError[] => {
  const map = new Map(current.map((error) => [`${error.profileId}:${error.message}`, error]))
  incoming.forEach((error) => map.set(`${error.profileId}:${error.message}`, error))
  return [...map.values()]
}

const setLoading = (key: string, value: boolean): void => {
  setState({ loading: { ...getState().loading, [key]: value } })
}

const repoKey = (profileId: string, fullName: string): string => `${profileId}:${fullName}`

export const profileFor = (profiles: ForgeProfile[], profileId?: string): ForgeProfile | undefined =>
  profiles.find((profile) => profile.id === profileId)

/** Prefer the locally cached picture so the device needs no network access. */
export const avatarFor = (profile?: ForgeProfile, info?: ForgeUserProfile): string | undefined =>
  profile?.avatarData ?? info?.avatarUrl ?? profile?.avatarUrl

/* ------------------------------------------------------------------ */
/* Data loading                                                        */
/* ------------------------------------------------------------------ */

const loadRepos = async (): Promise<void> => {
  if (getState().loading.repos) return
  setLoading('repos', true)
  try {
    const bundle = await request<DataBundle<RepoSummary>>('get', 'repos')
    setState({ repos: bundle.items, errors: mergeErrors(getState().errors, bundle.errors) })
  } catch (error) {
    toast(messageOf(error), 'error')
  } finally {
    setLoading('repos', false)
  }
}

const loadIssues = async (): Promise<void> => {
  if (getState().loading.issues) return
  setLoading('issues', true)
  try {
    const bundle = await request<DataBundle<IssueSummary>>('get', 'issues')
    setState({ issues: bundle.items, errors: mergeErrors(getState().errors, bundle.errors) })
  } catch (error) {
    toast(messageOf(error), 'error')
  } finally {
    setLoading('issues', false)
  }
}

const loadPulls = async (): Promise<void> => {
  if (getState().loading.pulls) return
  setLoading('pulls', true)
  try {
    const bundle = await request<DataBundle<PullSummary>>('get', 'pulls')
    setState({ pulls: bundle.items, errors: mergeErrors(getState().errors, bundle.errors) })
  } catch (error) {
    toast(messageOf(error), 'error')
  } finally {
    setLoading('pulls', false)
  }
}

const loadNotifications = async (): Promise<void> => {
  if (getState().loading.notifications) return
  setLoading('notifications', true)
  try {
    const bundle = await request<DataBundle<NotificationItem>>('get', 'notifications')
    setState({ notifications: bundle.items, errors: mergeErrors(getState().errors, bundle.errors) })
  } catch (error) {
    toast(messageOf(error), 'error')
  } finally {
    setLoading('notifications', false)
  }
}

const loadProfileInfo = async (profileId: string, silent = false): Promise<void> => {
  try {
    const info = await request<ForgeUserProfile>('get', 'profile', { profileId })
    setState({ profileInfos: { ...getState().profileInfos, [profileId]: info } })
  } catch (error) {
    if (!silent) toast(messageOf(error), 'error')
  }
}

const loadPipelines = async (profileId: string | 'all', repoFullName?: string): Promise<void> => {
  if (repoFullName) {
    if (profileId === 'all') return
    try {
      const bundle = await request<DataBundle<PipelineRun>>('get', 'pipelines', { profileId, repoFullName })
      patchRepoData(repoKey(profileId, repoFullName), { pipelines: bundle.items })
    } catch (error) {
      toast(messageOf(error), 'error')
    }
    return
  }
  const key = `pipelines:${profileId}`
  if (getState().loading[key]) return
  setState({ pipelinesKey: profileId, pipelines: [] })
  setLoading(key, true)
  try {
    if (profileId === 'all') {
      const profiles = getState().profiles.filter((profile) => profile.enabled)
      const bundles = await Promise.all(
        profiles.map((profile) =>
          request<DataBundle<PipelineRun>>('get', 'pipelines', { profileId: profile.id }).catch(
            () => ({ items: [], errors: [] }) as DataBundle<PipelineRun>,
          ),
        ),
      )
      if (getState().pipelinesKey !== 'all') return
      const items = bundles
        .flatMap((bundle) => bundle.items)
        .sort((a, b) => (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt))
      setState({ pipelines: items })
    } else {
      const bundle = await request<DataBundle<PipelineRun>>('get', 'pipelines', { profileId })
      if (getState().pipelinesKey !== profileId) return
      setState({ pipelines: bundle.items })
    }
  } catch (error) {
    toast(messageOf(error), 'error')
  } finally {
    setLoading(key, false)
  }
}

const patchRepoData = (key: string, patch: Partial<RepoData>): void => {
  const existing = getState().repoData[key] ?? {}
  setState({ repoData: { ...getState().repoData, [key]: { ...existing, ...patch } } })
}

const loadRepoData = async (profileId: string, fullName: string): Promise<void> => {
  const key = repoKey(profileId, fullName)
  if (getState().repoData[key]?.loading) return
  patchRepoData(key, { loading: true, errors: [] })
  const repo = { profileId, fullName }
  const [issues, pulls, pipelines] = await Promise.allSettled([
    request<DataBundle<IssueSummary>>('get', 'issues', { repo }),
    request<DataBundle<PullSummary>>('get', 'pulls', { repo }),
    request<DataBundle<PipelineRun>>('get', 'pipelines', { profileId, repoFullName: fullName }),
  ])
  patchRepoData(key, {
    loading: false,
    issues: issues.status === 'fulfilled' ? issues.value.items : undefined,
    pulls: pulls.status === 'fulfilled' ? pulls.value.items : undefined,
    pipelines: pipelines.status === 'fulfilled' ? pipelines.value.items : undefined,
    errors: [issues, pulls, pipelines]
      .flatMap((result) => (result.status === 'fulfilled' ? result.value.errors : []))
      .filter(Boolean),
  })
}

const loadIssueDetail = async (profileId: string, fullName: string, number: number): Promise<void> => {
  const key = `${profileId}:${fullName}:${number}`
  if (getState().issueDetails[key]) return
  try {
    const detail = await request<IssueDetail>('get', 'issue', { profileId, repoFullName: fullName, number })
    setState({ issueDetails: { ...getState().issueDetails, [key]: detail } })
  } catch (error) {
    toast(messageOf(error), 'error')
  }
}

const loadPullDetail = async (profileId: string, fullName: string, number: number): Promise<void> => {
  const key = `${profileId}:${fullName}:${number}`
  if (getState().pullDetails[key]) return
  try {
    const detail = await request<PullDetail>('get', 'pull', { profileId, repoFullName: fullName, number })
    setState({ pullDetails: { ...getState().pullDetails, [key]: detail } })
  } catch (error) {
    toast(messageOf(error), 'error')
  }
}

/* ------------------------------------------------------------------ */
/* Navigation                                                          */
/* ------------------------------------------------------------------ */

const push = (view: View): void => {
  const { tab, stacks } = getState()
  const current = stacks[tab]
  setState({ stacks: { ...stacks, [tab]: { entries: [...current.entries, view], forward: [] } } })
}

const back = (): void => {
  const { tab, stacks } = getState()
  const current = stacks[tab]
  if (current.entries.length === 0) return
  const entries = current.entries.slice(0, -1)
  const last = current.entries[current.entries.length - 1]
  setState({ stacks: { ...stacks, [tab]: { entries, forward: [last, ...current.forward] } } })
}

const forward = (): void => {
  const { tab, stacks } = getState()
  const current = stacks[tab]
  if (current.forward.length === 0) return
  const [next, ...rest] = current.forward
  setState({ stacks: { ...stacks, [tab]: { entries: [...current.entries, next], forward: rest } } })
}

const setTab = (tab: TabId): void => {
  const currentTab = getState().tab
  if (tab === currentTab) {
    // Tapping the active tab returns to that tab's root.
    const { stacks } = getState()
    if (stacks[tab].entries.length > 0) {
      setState({ stacks: { ...stacks, [tab]: { entries: [], forward: [] } } })
    }
    return
  }
  setState({ tab })
  const snapshot = getState()
  if ((tab === 'home' || tab === 'inbox') && snapshot.repos.length === 0) void loadRepos()
  if (tab === 'home' && snapshot.issues.length === 0) void loadIssues()
  if (tab === 'home' && snapshot.pulls.length === 0) void loadPulls()
  if (tab === 'inbox' && snapshot.notifications.length === 0) void loadNotifications()
}

const openProfile = (profileId: string | 'all', title: string): void => {
  push({ kind: 'profile', profileId, title })
  void loadPipelines(profileId)
}

const openRepo = (repo: RepoSummary): void => {
  push({ kind: 'repo', profileId: repo.profileId, repoFullName: repo.fullName, title: repo.name })
  void loadRepoData(repo.profileId, repo.fullName)
}

const openIssue = (issue: IssueSummary): void => {
  push({
    kind: 'issue',
    profileId: issue.profileId,
    repoFullName: issue.repoFullName,
    number: issue.number,
    title: issue.title,
  })
  void loadIssueDetail(issue.profileId, issue.repoFullName, issue.number)
}

const openPull = (pull: PullSummary): void => {
  push({
    kind: 'pull',
    profileId: pull.profileId,
    repoFullName: pull.repoFullName,
    number: pull.number,
    title: pull.title,
  })
  void loadPullDetail(pull.profileId, pull.repoFullName, pull.number)
}

const editAccount = (profileId?: string): void => {
  setState({ tab: 'accounts' })
  push({ kind: 'editor', profileId })
}

const openSettings = (): void => setState({ tab: 'settings' })

const setZoom = (value: number): void => {
  const zoom = Math.min(160, Math.max(75, Math.round(value)))
  setState({ zoom })
  void request('set', 'settings:zoom', { zoom }).catch((error: unknown) => toast(messageOf(error), 'error'))
}

const setPaused = (paused: boolean): void => {
  setState({ paused })
  void request('set', 'settings:pause', { paused }).catch((error: unknown) => toast(messageOf(error), 'error'))
}

/* ------------------------------------------------------------------ */
/* Account + item actions                                              */
/* ------------------------------------------------------------------ */

const moveAccount = async (profileId: string, direction: -1 | 1): Promise<void> => {
  const profiles = [...getState().profiles]
  const index = profiles.findIndex((profile) => profile.id === profileId)
  const target = index + direction
  if (index < 0 || target < 0 || target >= profiles.length) return
  const [item] = profiles.splice(index, 1)
  profiles.splice(target, 0, item)
  setState({ profiles })
  try {
    await request('set', 'profile:reorder', { ids: profiles.map((profile) => profile.id) })
  } catch (error) {
    toast(messageOf(error), 'error')
  }
}

const saveAccount = async (draft: ProfileDraft): Promise<boolean> => {
  try {
    const saved = await request<ForgeProfile>('set', 'profile:save', { draft })
    back()
    toast(draft.id ? 'Account updated' : 'Account added', 'success')
    if (saved?.id) void loadProfileInfo(saved.id, true)
    void loadRepos()
    void loadIssues()
    void loadPulls()
    void loadNotifications()
    return true
  } catch (error) {
    toast(messageOf(error), 'error')
    return false
  }
}

const deleteAccount = async (profileId: string): Promise<void> => {
  try {
    await request('set', 'profile:delete', { profileId })
    back()
    toast('Account removed', 'success')
    void refresh()
  } catch (error) {
    toast(messageOf(error), 'error')
  }
}

const testAccount = async (
  draft: ProfileDraft,
  profileId?: string,
): Promise<{ ok: boolean; login?: string; name?: string; error?: string }> => {
  try {
    return await request('set', 'profile:test', { draft, profileId })
  } catch (error) {
    return { ok: false, error: messageOf(error) }
  }
}

const setColors = async (profileId: string, primaryColor: string, secondaryColor: string): Promise<void> => {
  setState({
    profiles: getState().profiles.map((profile) =>
      profile.id === profileId ? { ...profile, primaryColor, secondaryColor } : profile,
    ),
  })
  try {
    await request('set', 'profile:colors', { profileId, primaryColor, secondaryColor })
  } catch (error) {
    toast(messageOf(error), 'error')
  }
}

const markNotificationRead = async (notification: NotificationItem): Promise<void> => {  setState({
    notifications: getState().notifications.map((entry) =>
      entry.profileId === notification.profileId && entry.id === notification.id ? { ...entry, unread: false } : entry,
    ),
  })
  try {
    await request('set', 'notification:read', { profileId: notification.profileId, id: notification.id })
  } catch (error) {
    toast(messageOf(error), 'error')
  }
}

const markAllNotificationsRead = async (): Promise<void> => {
  setState({ notifications: getState().notifications.map((notification) => ({ ...notification, unread: false })) })
  try {
    await request('set', 'notifications:readAll')
  } catch (error) {
    toast(messageOf(error), 'error')
  }
  void loadNotifications()
}

const commentIssue = async (detail: IssueDetail | PullDetail, body: string): Promise<boolean> => {
  try {
    await request('set', 'issue:comment', {
      profileId: detail.profileId,
      repoFullName: detail.repoFullName,
      number: detail.number,
      body,
      kind: detail.isPullRequest ? 'pull' : 'issue',
    })
    const key = `${detail.profileId}:${detail.repoFullName}:${detail.number}`
    setState({
      issueDetails: { ...getState().issueDetails, [key]: undefined },
      pullDetails: { ...getState().pullDetails, [key]: undefined },
    })
    if (detail.isPullRequest) void loadPullDetail(detail.profileId, detail.repoFullName, detail.number)
    else void loadIssueDetail(detail.profileId, detail.repoFullName, detail.number)
    toast('Comment sent', 'success')
    return true
  } catch (error) {
    toast(messageOf(error), 'error')
    return false
  }
}

const setIssueState = async (detail: IssueDetail | PullDetail, next: 'open' | 'closed'): Promise<void> => {
  try {
    await request('set', 'issue:state', {
      profileId: detail.profileId,
      repoFullName: detail.repoFullName,
      number: detail.number,
      state: next,
      kind: detail.isPullRequest ? 'pull' : 'issue',
    })
    const key = `${detail.profileId}:${detail.repoFullName}:${detail.number}`
    if (detail.isPullRequest && getState().pullDetails[key]) {
      setState({ pullDetails: { ...getState().pullDetails, [key]: undefined } })
      void loadPullDetail(detail.profileId, detail.repoFullName, detail.number)
    } else if (getState().issueDetails[key]) {
      setState({ issueDetails: { ...getState().issueDetails, [key]: undefined } })
      void loadIssueDetail(detail.profileId, detail.repoFullName, detail.number)
    }
    setState({
      issues: getState().issues.map((issue) =>
        issue.profileId === detail.profileId && issue.repoFullName === detail.repoFullName && issue.number === detail.number
          ? { ...issue, state: next }
          : issue,
      ),
    })
    toast(next === 'closed' ? 'Closed' : 'Reopened', 'success')
  } catch (error) {
    toast(messageOf(error), 'error')
  }
}

const starRepo = async (repo: RepoSummary, starred: boolean): Promise<void> => {
  try {
    await request('set', 'repo:star', { profileId: repo.profileId, repoFullName: repo.fullName, starred })
    toast(starred ? 'Starred' : 'Unstarred', 'success')
  } catch (error) {
    toast(messageOf(error), 'error')
  }
}

const refresh = async (): Promise<void> => {
  setState({ errors: [], repoData: {}, issueDetails: {}, pullDetails: {} })
  try {
    await request('set', 'refresh', {})
  } catch (error) {
    toast(messageOf(error), 'error')
    return
  }
  void loadRepos()
  void loadIssues()
  void loadPulls()
  void loadNotifications()
  const view = currentView(getState())
  if (view?.kind === 'profile') void loadPipelines(view.profileId)
  if (view?.kind === 'repo') void loadRepoData(view.profileId, view.repoFullName)
  toast('Refreshing…')
}

const openUrl = (url?: string): void => {
  if (!url) return
  void request('set', 'open:url', { url }).catch(() => window.open(url, '_blank', 'noopener'))
}

const openNotification = (notification: NotificationItem): void => {
  push({ kind: 'notification', notification })
  if (getState().preferences.openNotificationInBrowser && notification.webUrl) openUrl(notification.webUrl)
}

/** Back to the account grid (the top-left "home" of the app). */
const switchToGrid = (): void => {
  const { stacks } = getState()
  setState({ tab: 'home', stacks: { ...stacks, home: { entries: [], forward: [] } } })
}

const openNotifications = (): void => {
  setState({ tab: 'inbox' })
  if (getState().notifications.length === 0) void loadNotifications()
}

/* ------------------------------------------------------------------ */
/* Bootstrap                                                           */
/* ------------------------------------------------------------------ */

let initialized = false

const init = async (): Promise<void> => {
  if (initialized) return
  initialized = true

  onUpdate((message) => {
    if (message.request === 'profiles') {
      const profiles = message.payload as ForgeProfile[]
      setState({ profiles })
      profiles.forEach((profile) => {
        if (!getState().profileInfos[profile.id]) void loadProfileInfo(profile.id, true)
      })
    }
    if (message.request === 'context') setState({ context: message.payload as CurrentProject | null })
    if (message.request === 'notifications') void loadNotifications()
  })

  try {
    const bootstrap = await request<{
      profiles: ForgeProfile[]
      activeProfileId: string
      context: CurrentProject | null
      secretInfo: { mode: 'file' | 'keyring'; keyringAvailable: boolean }
      preferences: AppPreferences
    }>('get', 'profiles')
    const preferences = bootstrap.preferences ?? defaultPreferences
    setState({
      profiles: bootstrap.profiles,
      preferences,
      zoom: preferences.uiZoom || 100,
      paused: Boolean(preferences.paused),
      context: bootstrap.context,
      secretMode: bootstrap.secretInfo.mode,
      keyringAvailable: bootstrap.secretInfo.keyringAvailable,
      ready: true,
    })
    bootstrap.profiles.forEach((profile) => void loadProfileInfo(profile.id, true))

    const defaultProfile = preferences.defaultProfileId
      ? bootstrap.profiles.find((profile) => profile.id === preferences.defaultProfileId && profile.enabled)
      : undefined
    if (defaultProfile) {
      setState({
        stacks: {
          ...getState().stacks,
          home: { entries: [{ kind: 'profile', profileId: defaultProfile.id, title: defaultProfile.label }], forward: [] },
        },
      })
      void loadPipelines(defaultProfile.id)
    }
  } catch (error) {
    setState({ ready: true })
    toast(messageOf(error), 'error')
  }

  void loadRepos()
  void loadIssues()
  void loadPulls()
  void loadNotifications()
}

export const appActions = {
  init,
  setTab,
  back,
  forward,
  openProfile,
  openRepo,
  openIssue,
  openPull,
  editAccount,
  openSettings,
  setZoom,
  setPaused,
  refresh,
  moveAccount,
  saveAccount,
  deleteAccount,
  testAccount,
  setColors,
  markNotificationRead,
  markAllNotificationsRead,
  commentIssue,
  setIssueState,
  starRepo,
  openUrl,
  openNotification,
  switchToGrid,
  openNotifications,
  loadPipelines,
}
