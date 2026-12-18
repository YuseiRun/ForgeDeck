import type {
  CheckState,
  ForgeUserProfile,
  IssueDetail,
  IssueSummary,
  NotificationItem,
  PipelineRun,
  PipelineStatus,
  PullDetail,
  PullSummary,
  RepoSummary,
} from '../../shared/types'
import { ForgeHttpError, forgeRequest } from '../http'
import type { AdapterContext, ForgeAdapter } from './types'
import { splitFullName } from './types'

interface FjUser {
  login: string
  full_name?: string
  avatar_url?: string
  html_url?: string
  bio?: string
  followers_count?: number
  following_count?: number
}

interface FjRepo {
  name: string
  full_name: string
  owner: { login: string }
  description: string | null
  private: boolean
  fork: boolean
  archived: boolean
  stars_count: number
  forks_count: number
  open_issues_count: number
  language: string | null
  default_branch: string
  updated_at: string
  html_url: string
  clone_url: string
  ssh_url: string
}

interface FjLabel {
  name: string
  color?: string
}

interface FjIssue {
  number: number
  title: string
  state: string
  user?: { login: string }
  labels?: FjLabel[]
  comments?: number
  created_at: string
  updated_at: string
  html_url: string
  pull_request?: unknown
  body?: string | null
  repository?: { full_name: string }
}

interface FjPull extends FjIssue {
  head?: { ref: string; sha: string }
  base?: { ref: string }
  merged_at?: string | null
  merged?: boolean
  draft?: boolean
  additions?: number
  deletions?: number
  changed_files?: number
}

interface FjNotification {
  id: string | number
  unread: boolean
  reason?: string
  updated_at: string
  subject?: { title: string; type?: string; url?: string | null }
  repository?: { full_name: string; html_url: string }
  repo?: { full_name: string; html_url: string }
}

interface FjRun {
  id: number | string
  name?: string
  display_title?: string
  head_branch?: string
  event?: string
  status?: string
  conclusion?: string | null
  created_at?: string
  updated_at?: string
  html_url?: string
}

const PAGE_SIZE = 50
const MAX_REPO_PAGES = 3
const MAX_LIST_PAGES = 2

const mapRepo = (repo: FjRepo, profileId: string): RepoSummary => ({
  profileId,
  provider: 'forgejo',
  owner: repo.owner.login,
  name: repo.name,
  fullName: repo.full_name,
  description: repo.description,
  private: repo.private,
  fork: repo.fork,
  archived: repo.archived,
  stars: repo.stars_count,
  forks: repo.forks_count,
  openIssues: repo.open_issues_count,
  language: repo.language,
  defaultBranch: repo.default_branch,
  updatedAt: repo.updated_at,
  webUrl: repo.html_url,
  cloneUrl: repo.clone_url,
  sshUrl: repo.ssh_url,
})

const mapIssue = (issue: FjIssue, profileId: string): IssueSummary => ({
  profileId,
  provider: 'forgejo',
  repoFullName: issue.repository?.full_name ?? issue.html_url.split('/').slice(3, 5).join('/'),
  number: issue.number,
  title: issue.title,
  state: issue.state === 'closed' ? 'closed' : 'open',
  author: issue.user?.login,
  labels: (issue.labels ?? []).map((label) => ({ name: label.name, color: label.color })),
  comments: issue.comments ?? 0,
  createdAt: issue.created_at,
  updatedAt: issue.updated_at,
  webUrl: issue.html_url,
  isPullRequest: Boolean(issue.pull_request),
})

const mapPull = (pull: FjPull, profileId: string, checkState: CheckState = 'unknown'): PullSummary => ({
  ...mapIssue(pull, profileId),
  isPullRequest: true,
  draft: Boolean(pull.draft),
  merged: Boolean(pull.merged || pull.merged_at),
  headBranch: pull.head?.ref ?? '',
  baseBranch: pull.base?.ref ?? '',
  checkState,
})

const mapRunStatus = (run: FjRun): PipelineStatus => {
  const status = (run.status ?? '').toLowerCase()
  const conclusion = (run.conclusion ?? '').toLowerCase()
  if (status === 'queued' || status === 'waiting' || status === 'requested') return 'queued'
  if (status === 'running' || status === 'in_progress') return 'in_progress'
  switch (conclusion) {
    case 'success':
      return 'success'
    case 'failure':
    case 'timed_out':
      return 'failure'
    case 'cancelled':
      return 'cancelled'
    case 'skipped':
    case 'neutral':
      return 'skipped'
    default:
      return status === 'success' ? 'success' : status === 'failure' ? 'failure' : 'unknown'
  }
}

const notificationType = (type?: string): NotificationItem['type'] => {
  switch ((type ?? '').toLowerCase()) {
    case 'issue':
      return 'issue'
    case 'pull':
    case 'pullrequest':
      return 'pull'
    case 'commit':
      return 'commit'
    case 'discussion':
      return 'discussion'
    case 'release':
      return 'release'
    default:
      return 'other'
  }
}

export class ForgejoAdapter implements ForgeAdapter {
  readonly profile: AdapterContext['profile']
  private readonly token?: string
  private readonly apiBase: string

  constructor({ profile, token }: AdapterContext) {
    this.profile = profile
    this.token = token
    const base = (profile.apiUrl || `${profile.serverUrl}/api/v1`).replace(/\/+$/, '')
    this.apiBase = base
  }

  private request<T>(path: string, init: { method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'; body?: unknown } = {}) {
    const url = path.startsWith('http') ? path : `${this.apiBase}${path}`
    return forgeRequest<T>(url, {
      ...init,
      provider: this.profile.provider,
      token: this.token,
      insecureTls: this.profile.insecureTls,
    })
  }

  private async paginate<T>(path: string, maxPages: number, pageParam = 'page'): Promise<T[]> {
    const items: T[] = []
    const separator = path.includes('?') ? '&' : '?'
    for (let page = 1; page <= maxPages; page += 1) {
      const url = `${this.apiBase}${path}${separator}${pageParam}=${page}&limit=${PAGE_SIZE}`
      const batch = await forgeRequest<T[]>(url, {
        provider: this.profile.provider,
        token: this.token,
        insecureTls: this.profile.insecureTls,
      })
      if (!Array.isArray(batch) || batch.length === 0) break
      items.push(...batch)
      if (batch.length < PAGE_SIZE) break
    }
    return items
  }

  async getProfile(): Promise<ForgeUserProfile> {
    const user = await this.request<FjUser>('/user')
    return {
      profileId: this.profile.id,
      login: user.login,
      name: user.full_name,
      avatarUrl: user.avatar_url,
      bio: user.bio,
      followers: user.followers_count,
      following: user.following_count,
      webUrl: user.html_url ?? this.profile.serverUrl,
    }
  }

  async listRepos(): Promise<RepoSummary[]> {
    const repos = await this.paginate<FjRepo>('/user/repos', MAX_REPO_PAGES)
    return repos.map((repo) => mapRepo(repo, this.profile.id))
  }

  async listStarred(): Promise<RepoSummary[]> {
    const repos = await this.paginate<FjRepo>('/user/starred', MAX_LIST_PAGES)
    return repos.map((repo) => mapRepo(repo, this.profile.id))
  }

  async listIssues(repo?: string): Promise<IssueSummary[]> {
    if (repo) {
      const [owner, name] = splitFullName(repo)
      const issues = await this.paginate<FjIssue>(`/repos/${owner}/${name}/issues?state=open&type=issues`, MAX_LIST_PAGES)
      return issues.filter((issue) => !issue.pull_request).map((issue) => mapIssue(issue, this.profile.id))
    }
    const issues = await this.paginate<FjIssue>('/repos/issues/search?state=open&type=issues', MAX_LIST_PAGES)
    return issues.filter((issue) => !issue.pull_request).map((issue) => mapIssue(issue, this.profile.id))
  }

  async listPulls(repo?: string): Promise<PullSummary[]> {
    if (repo) {
      const [owner, name] = splitFullName(repo)
      const pulls = await this.paginate<FjPull>(`/repos/${owner}/${name}/pulls?state=open`, MAX_LIST_PAGES)
      return pulls.map((pull) => mapPull(pull, this.profile.id))
    }
    const pulls = await this.paginate<FjPull>('/repos/issues/search?state=open&type=pulls', MAX_LIST_PAGES)
    return pulls
      .filter((entry) => entry.pull_request)
      .map((entry) => mapPull(entry, this.profile.id))
  }

  async listNotifications(): Promise<NotificationItem[]> {
    let notifications: FjNotification[] = []
    try {
      notifications = await this.paginate<FjNotification>('/notifications', 2)
    } catch (error) {
      if (error instanceof ForgeHttpError && error.status === 404) return []
      throw error
    }
    return notifications.map((notification) => {
      const repository = notification.repository ?? notification.repo
      const repoUrl = repository?.html_url
      const subjectUrl = notification.subject?.url ?? undefined
      let webUrl = repoUrl
      if (subjectUrl) {
        const number = subjectUrl.match(/(\d+)$/)?.[1]
        if (repoUrl && number) webUrl = `${repoUrl}/${notification.subject?.type === 'Pull' ? 'pulls' : 'issues'}/${number}`
        else if (/^https?:/.test(subjectUrl)) webUrl = subjectUrl
      }
      return {
        profileId: this.profile.id,
        id: String(notification.id),
        repoFullName: repository?.full_name,
        title: notification.subject?.title ?? 'Notification',
        reason: notification.reason,
        unread: notification.unread,
        updatedAt: notification.updated_at,
        webUrl,
        type: notificationType(notification.subject?.type),
      }
    })
  }

  async listPipelines(repo: string): Promise<PipelineRun[]> {
    const [owner, name] = splitFullName(repo)
    const shape = async (path: string): Promise<FjRun[]> => {
      const data = await this.request<{ workflow_runs?: FjRun[]; data?: FjRun[] } | FjRun[]>(path)
      if (Array.isArray(data)) return data
      return data.workflow_runs ?? data.data ?? []
    }
    let runs: FjRun[] = []
    try {
      runs = await shape(`/repos/${owner}/${name}/actions/runs?limit=10`)
    } catch (error) {
      if (!(error instanceof ForgeHttpError) || error.status !== 404) throw error
      try {
        runs = await shape(`/repos/${owner}/${name}/actions/tasks?limit=10`)
      } catch (inner) {
        if (inner instanceof ForgeHttpError && inner.status === 404) return []
        throw inner
      }
    }
    return runs.map((run) => ({
      profileId: this.profile.id,
      repoFullName: repo,
      id: String(run.id),
      name: run.display_title || run.name || 'Pipeline',
      branch: run.head_branch,
      event: run.event,
      status: mapRunStatus(run),
      createdAt: run.created_at ?? '',
      updatedAt: run.updated_at,
      webUrl: run.html_url,
    }))
  }

  async getRepo(repo: string): Promise<RepoSummary> {
    const [owner, name] = splitFullName(repo)
    return mapRepo(await this.request<FjRepo>(`/repos/${owner}/${name}`), this.profile.id)
  }

  async getIssue(repo: string, number: number): Promise<IssueDetail> {
    const [owner, name] = splitFullName(repo)
    const issue = await this.request<FjIssue>(`/repos/${owner}/${name}/issues/${number}`)
    const comments = await this.request<Array<{ id: number; user?: { login: string }; body: string; created_at: string }>>(
      `/repos/${owner}/${name}/issues/${number}/comments`,
    )
    return {
      ...mapIssue(issue, this.profile.id),
      body: issue.body ?? undefined,
      commentItems: comments.map((comment) => ({
        id: String(comment.id),
        author: comment.user?.login,
        body: comment.body,
        createdAt: comment.created_at,
      })),
    }
  }

  async getPull(repo: string, number: number): Promise<PullDetail> {
    const [owner, name] = splitFullName(repo)
    const pull = await this.request<FjPull>(`/repos/${owner}/${name}/pulls/${number}`)
    let checkState: CheckState = 'unknown'
    if (pull.head?.sha) {
      try {
        const combined = await this.request<{ state: string }>(
          `/repos/${owner}/${name}/commits/${pull.head.sha}/status`,
        )
        checkState =
          combined.state === 'success'
            ? 'success'
            : combined.state === 'failure' || combined.state === 'error'
              ? 'failure'
              : combined.state === 'pending'
                ? 'pending'
                : 'unknown'
      } catch {
        try {
          const statuses = await this.request<Array<{ status: string }>>(
            `/repos/${owner}/${name}/commits/${pull.head.sha}/statuses`,
          )
          const values = statuses.map((entry) => entry.status)
          checkState = values.some((value) => value === 'failure' || value === 'error')
            ? 'failure'
            : values.some((value) => value === 'pending')
              ? 'pending'
              : values.some((value) => value === 'success')
                ? 'success'
                : 'unknown'
        } catch {
          // no status info
        }
      }
    }
    let comments: Array<{ id: number; user?: { login: string }; body: string; created_at: string }> = []
    try {
      comments = await this.request(`/repos/${owner}/${name}/issues/${number}/comments`)
    } catch {
      // ignore
    }
    return {
      ...mapPull(pull, this.profile.id, checkState),
      body: pull.body ?? undefined,
      additions: pull.additions,
      deletions: pull.deletions,
      changedFiles: pull.changed_files,
      commentItems: comments.map((comment) => ({
        id: String(comment.id),
        author: comment.user?.login,
        body: comment.body,
        createdAt: comment.created_at,
      })),
    }
  }

  async commentIssue(repo: string, number: number, body: string, _kind?: 'issue' | 'pull'): Promise<void> {
    const [owner, name] = splitFullName(repo)
    await this.request(`/repos/${owner}/${name}/issues/${number}/comments`, { method: 'POST', body: { body } })
  }

  async setIssueState(repo: string, number: number, state: 'open' | 'closed', _kind?: 'issue' | 'pull'): Promise<void> {
    const [owner, name] = splitFullName(repo)
    await this.request(`/repos/${owner}/${name}/issues/${number}`, { method: 'PATCH', body: { state } })
  }

  async markNotificationRead(id: string): Promise<void> {
    await this.request(`/notifications/threads/${id}`, { method: 'PATCH' })
  }

  async setStarred(repo: string, starred: boolean): Promise<void> {
    const [owner, name] = splitFullName(repo)
    await this.request(`/user/starred/${owner}/${name}`, { method: starred ? 'PUT' : 'DELETE' })
  }
}
