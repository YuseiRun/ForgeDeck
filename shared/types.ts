/**
 * Shared types used by both the ForgeDeck server and the Car Thing UI.
 * The server talks to GitHub / Codeberg / Forgejo and normalizes everything
 * into these structures so the UI never has to care which forge it came from.
 */

export type ProviderKind = 'github' | 'forgejo' | 'codeberg' | 'gitlab'

export const PROVIDER_KINDS: ProviderKind[] = ['github', 'codeberg', 'forgejo', 'gitlab']

export type TabId = 'home' | 'inbox' | 'accounts' | 'settings'

/** A configured account/instance. Secrets live outside of this object. */
export interface ForgeProfile {
  id: string
  label: string
  provider: ProviderKind
  /** Web origin, e.g. https://github.com or http://192.168.1.XX:3000 */
  serverUrl: string
  /** Optional API override (GitHub Enterprise, reverse proxies, ...) */
  apiUrl?: string
  username?: string
  displayName?: string
  /** Avatar URL reported by the forge, if any. */
  avatarUrl?: string
  /** Local copy of the avatar (data URL) so the device needs no network access. */
  avatarData?: string
  /** Whether an access token is stored for this account (never the token itself). */
  hasToken?: boolean
  /** Primary color: used as the background for this account's items. */
  primaryColor: string
  /** Secondary color: used as the text color for this account's items. */
  secondaryColor: string
  enabled: boolean
  /** Accept self-signed certs. Only applies to https. */
  insecureTls: boolean
  /** Optional path to an SSH key, used for clone URLs / future git ops. */
  sshKeyPath?: string
  createdAt: string
  updatedAt: string
}

/** Payload for creating or editing a profile from the UI. */
export interface ProfileDraft {
  id?: string
  label: string
  provider: ProviderKind
  serverUrl: string
  apiUrl?: string
  primaryColor: string
  secondaryColor: string
  enabled?: boolean
  insecureTls?: boolean
  sshKeyPath?: string
  /** Only sent when the user entered a (new) token. */
  token?: string
}

export interface RepoTarget {
  profileId: string
  fullName: string
}

export interface ForgeUserProfile {
  profileId: string
  login: string
  name?: string
  avatarUrl?: string
  bio?: string
  followers?: number
  following?: number
  publicRepos?: number
  webUrl: string
}

export interface RepoSummary {
  profileId: string
  provider: ProviderKind
  owner: string
  name: string
  fullName: string
  description?: string | null
  private: boolean
  fork: boolean
  archived: boolean
  stars: number
  forks: number
  openIssues: number
  language?: string | null
  defaultBranch: string
  updatedAt?: string
  pushedAt?: string
  webUrl: string
  cloneUrl: string
  sshUrl?: string
}

export interface ForgeLabel {
  name: string
  color?: string
}

export interface IssueSummary {
  profileId: string
  provider: ProviderKind
  repoFullName: string
  number: number
  title: string
  state: 'open' | 'closed'
  author?: string
  labels: ForgeLabel[]
  comments: number
  createdAt: string
  updatedAt: string
  webUrl: string
  isPullRequest: boolean
}

export type CheckState = 'success' | 'failure' | 'pending' | 'unknown'

export interface PullSummary extends IssueSummary {
  draft: boolean
  merged: boolean
  headBranch: string
  baseBranch: string
  checkState: CheckState
}

export interface IssueComment {
  id: string
  author?: string
  body: string
  createdAt: string
}

export interface IssueDetail extends IssueSummary {
  body?: string
  commentItems: IssueComment[]
}

export interface PullDetail extends PullSummary {
  body?: string
  additions?: number
  deletions?: number
  changedFiles?: number
  commentItems: IssueComment[]
}

export type PipelineStatus =
  | 'queued'
  | 'in_progress'
  | 'success'
  | 'failure'
  | 'cancelled'
  | 'skipped'
  | 'unknown'

export interface PipelineRun {
  profileId: string
  repoFullName: string
  id: string
  name: string
  branch?: string
  event?: string
  status: PipelineStatus
  createdAt: string
  updatedAt?: string
  webUrl?: string
}

export interface NotificationItem {
  profileId: string
  id: string
  repoFullName?: string
  title: string
  reason?: string
  unread: boolean
  updatedAt: string
  webUrl?: string
  type?: 'issue' | 'pull' | 'commit' | 'discussion' | 'release' | 'other'
  /** Set for pipeline notifications so the UI can color them. */
  ciStatus?: 'success' | 'failure'
}

/** Result of the "what project am I in" detector. */
export interface CurrentProject {
  path: string
  name: string
  remoteUrl?: string
  branch?: string
  host?: string
  owner?: string
  repo?: string
  /** Matched ForgeDeck profile, if any. */
  profileId?: string
  repoFullName?: string
  source: 'pinned' | 'terminal' | 'working-dir' | 'app'
}

export type ErrorScope = 'profile' | 'request'

export interface ProfileError {
  profileId?: string
  label?: string
  message: string
}

export interface DataBundle<T> {
  items: T[]
  errors: ProfileError[]
}

/* ------------------------------------------------------------------ */
/* Client <-> server message protocol                                  */
/* ------------------------------------------------------------------ */

export type GetRequest =
  | 'profiles'
  | 'profile'
  | 'context'
  | 'repos'
  | 'issues'
  | 'pulls'
  | 'notifications'
  | 'pipelines'
  | 'issue'
  | 'pull'
  | 'repo'
  | 'appSettings'

export type SetRequest =
  | 'profile:save'
  | 'profile:delete'
  | 'profile:reorder'
  | 'profile:test'
  | 'profile:colors'
  | 'profile:active'
  | 'notification:read'
  | 'notifications:readAll'
  | 'issue:comment'
  | 'issue:state'
  | 'repo:star'
  | 'open:url'
  | 'settings:zoom'
  | 'settings:pause'
  | 'refresh'

export type RequestName = GetRequest | SetRequest

export interface RequestMessage<T = unknown> {
  type: 'get' | 'set'
  request: RequestName
  /** The correlation id travels inside the payload as `__requestId`. */
  payload?: T
}

export interface ResponseMessage<T = unknown> {
  type: 'response'
  request: string
  payload: { ok: true; data: T } | { ok: false; error: string; profileErrors?: ProfileError[] }
}

export interface UpdateMessage<T = unknown> {
  type: 'update'
  request: 'profiles' | 'context' | 'repos' | 'issues' | 'pulls' | 'notifications'
  payload: T
}

export type ServerMessage = ResponseMessage | UpdateMessage

export interface SecretInfo {
  mode: 'file' | 'keyring'
  keyringAvailable: boolean
}

/** User-facing preferences that the UI needs on every screen. */
export interface AppPreferences {
  /** Profile dashboard to open on start. Empty means the grid. */
  defaultProfileId: string
  /** Data URL copy of the shared avatar image, if the user set one. */
  globalAvatar?: string
  /** Open the notification's web page on the host when it is tapped. */
  openNotificationInBrowser: boolean
  /** Colors for the merged "All Profiles" surfaces and mixed bubbles. */
  allPrimaryColor: string
  allSecondaryColor: string
  /** UI scale in percent (100 = normal). */
  uiZoom: number
  /** Hide the text under the top bar tab icons. */
  hideTabLabels: boolean
  /** Stop background refresh and project detection. */
  paused: boolean
}

export interface AppBootstrap {
  profiles: ForgeProfile[]
  activeProfileId: string
  context: CurrentProject | null
  secretInfo: SecretInfo
  preferences: AppPreferences
}
