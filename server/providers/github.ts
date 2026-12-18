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
import { forgeRequest, forgeRequestFull, nextLink } from '../http'
import type { AdapterContext, ForgeAdapter } from './types'
import { splitFullName } from './types'

interface GhUser {
  login: string
  name?: string
  avatar_url?: string
  html_url?: string
  bio?: string
  followers?: number
  following?: number
  public_repos?: number
}

interface GhRepo {
  name: string
  full_name: string
  owner: { login: string }
  description: string | null
  private: boolean
  fork: boolean
  archived: boolean
  stargazers_count: number
  forks_count: number
  open_issues_count: number
  language: string | null
  default_branch: string
  updated_at: string
  pushed_at: string
  html_url: string
  clone_url: string
  ssh_url: string
}

interface GhLabel {
  name: string
  color?: string
}

interface GhIssue {
  number: number
  title: string
  state: string
  user?: { login: string }
  labels: GhLabel[]
  comments: number
  created_at: string
  updated_at: string
  html_url: string
  pull_request?: unknown
  body?: string | null
  repository_url?: string
  draft?: boolean
}

interface GhPull extends GhIssue {
  head?: { ref: string; sha: string }
  base?: { ref: string }
  merged_at?: string | null
  additions?: number
  deletions?: number
  changed_files?: number
}

interface GhNotification {
  id: string
  unread: boolean
  reason: string
  updated_at: string
  subject: { title: string; type: string; url: string | null }
  repository: { full_name: string; html_url: string }
}

interface GhRun {
  id: number
  name: string
  head_branch?: string
  event?: string
  status?: string
  conclusion?: string | null
  created_at: string
  updated_at?: string
  html_url?: string
}

const MAX_REPO_PAGES = 3
const MAX_ISSUE_PAGES = 2

const mapRepo = (repo: GhRepo, profileId: string): RepoSummary => ({
  profileId,
  provider: 'github',
  owner: repo.owner.login,
  name: repo.name,
  fullName: repo.full_name,
  description: repo.description,
  private: repo.private,
  fork: repo.fork,
  archived: repo.archived,
  stars: repo.stargazers_count,
  forks: repo.forks_count,
  openIssues: repo.open_issues_count,
  language: repo.language,
  defaultBranch: repo.default_branch,
  updatedAt: repo.updated_at,
  pushedAt: repo.pushed_at,
  webUrl: repo.html_url,
  cloneUrl: repo.clone_url,
  sshUrl: repo.ssh_url,
})

const mapIssue = (issue: GhIssue, profileId: string): IssueSummary => {
  const repoFullName = issue.repository_url?.split('/repos/')[1] ?? issue.html_url.split('/').slice(3, 5).join('/')
  return {
    profileId,
    provider: 'github',
    repoFullName,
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
  }
}

const mapPull = (pull: GhPull, profileId: string, checkState: CheckState = 'unknown'): PullSummary => ({
  ...mapIssue(pull, profileId),
  isPullRequest: true,
  draft: Boolean(pull.draft),
  merged: Boolean(pull.merged_at),
  headBranch: pull.head?.ref ?? '',
  baseBranch: pull.base?.ref ?? '',
  checkState,
})

const mapRunStatus = (run: GhRun): PipelineStatus => {
  if (run.status === 'queued' || run.status === 'waiting' || run.status === 'requested') return 'queued'
  if (run.status === 'in_progress') return 'in_progress'
  switch (run.conclusion) {
    case 'success':
      return 'success'
    case 'failure':
    case 'timed_out':
    case 'action_required':
      return 'failure'
    case 'cancelled':
      return 'cancelled'
    case 'skipped':
    case 'neutral':
      return 'skipped'
    default:
      return 'unknown'
  }
}

const notificationType = (type: string): NotificationItem['type'] => {
  switch (type) {
    case 'Issue':
      return 'issue'
    case 'PullRequest':
      return 'pull'
    case 'Commit':
      return 'commit'
    case 'Discussion':
      return 'discussion'
    case 'Release':
      return 'release'
    default:
      return 'other'
  }
}

const notificationWebUrl = (notification: GhNotification): string | undefined => {
  const subject = notification.subject.url
  if (!subject) return notification.repository.html_url
  const base = notification.repository.html_url
  const match = subject.match(/\/(issues|pulls|commits)\/(\w+)$/)
  if (!match) return base
  const [, kind, id] = match
  if (kind === 'commits') return `${base}/commit/${id}`
  if (kind === 'pulls') return `${base}/pull/${id}`
  return `${base}/issues/${id}`
}

export class GithubAdapter implements ForgeAdapter {
  readonly profile: AdapterContext['profile']
  private readonly token?: string
  private readonly apiBase: string

  constructor({ profile, token }: AdapterContext) {
    this.profile = profile
    this.token = token
    this.apiBase = (profile.apiUrl || 'https://api.github.com').replace(/\/+$/, '')
  }

  private request<T>(path: string, init: { method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'; body?: unknown } = {}) {
    const url = path.startsWith('http') ? path : `${this.apiBase}${path}`
    return forgeRequest<T>(url, {
      ...init,
      provider: 'github',
      token: this.token,
      insecureTls: this.profile.insecureTls,
      headers: { 'X-GitHub-Api-Version': '2022-11-28' },
    })
  }

  private async paginate<T>(path: string, maxPages: number): Promise<T[]> {
    const items: T[] = []
    let url: string | undefined = path.startsWith('http') ? path : `${this.apiBase}${path}`
    let page = 0
    while (url && page < maxPages) {
      const response = await forgeRequestFull<T[]>(url, {
        provider: 'github',
        token: this.token,
        insecureTls: this.profile.insecureTls,
        headers: { 'X-GitHub-Api-Version': '2022-11-28' },
      })
      items.push(...(response.data ?? []))
      url = nextLink(response.headers)
      page += 1
    }
    return items
  }

  async getProfile(): Promise<ForgeUserProfile> {
    const user = await this.request<GhUser>('/user')
    return {
      profileId: this.profile.id,
      login: user.login,
      name: user.name,
      avatarUrl: user.avatar_url,
      bio: user.bio,
      followers: user.followers,
      following: user.following,
      publicRepos: user.public_repos,
      webUrl: user.html_url ?? this.profile.serverUrl,
    }
  }

  async listRepos(): Promise<RepoSummary[]> {
    const repos = await this.paginate<GhRepo>(
      '/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member',
      MAX_REPO_PAGES,
    )
    return repos.map((repo) => mapRepo(repo, this.profile.id))
  }

  async listStarred(): Promise<RepoSummary[]> {
    const repos = await this.paginate<GhRepo>('/user/starred?per_page=100', 2)
    return repos.map((repo) => mapRepo(repo, this.profile.id))
  }

  async listIssues(repo?: string): Promise<IssueSummary[]> {
    if (repo) {
      const [owner, name] = splitFullName(repo)
      const issues = await this.paginate<GhIssue>(
        `/repos/${owner}/${name}/issues?state=open&per_page=50&sort=updated`,
        MAX_ISSUE_PAGES,
      )
      return issues.filter((issue) => !issue.pull_request).map((issue) => mapIssue(issue, this.profile.id))
    }
    const issues = await this.paginate<GhIssue>('/issues?filter=all&state=open&per_page=50', MAX_ISSUE_PAGES)
    return issues.filter((issue) => !issue.pull_request).map((issue) => mapIssue(issue, this.profile.id))
  }

  async listPulls(repo?: string): Promise<PullSummary[]> {
    if (repo) {
      const [owner, name] = splitFullName(repo)
      const pulls = await this.paginate<GhPull>(
        `/repos/${owner}/${name}/pulls?state=open&per_page=30&sort=updated`,
        MAX_ISSUE_PAGES,
      )
      return pulls.map((pull) => mapPull(pull, this.profile.id))
    }
    // There is no global pulls endpoint; the issues feed contains PRs too.
    const issues = await this.paginate<GhIssue>('/issues?filter=all&state=open&per_page=50', MAX_ISSUE_PAGES)
    return issues.filter((issue) => issue.pull_request).map((issue) => mapPull(issue, this.profile.id))
  }

  async listNotifications(): Promise<NotificationItem[]> {
    const notifications = await this.paginate<GhNotification>('/notifications?all=false&per_page=50', 2)
    return notifications.map((notification) => ({
      profileId: this.profile.id,
      id: notification.id,
      repoFullName: notification.repository?.full_name,
      title: notification.subject.title,
      reason: notification.reason,
      unread: notification.unread,
      updatedAt: notification.updated_at,
      webUrl: notificationWebUrl(notification),
      type: notificationType(notification.subject.type),
    }))
  }

  async listPipelines(repo: string): Promise<PipelineRun[]> {
    const [owner, name] = splitFullName(repo)
    const response = await this.request<{ workflow_runs?: GhRun[] }>(
      `/repos/${owner}/${name}/actions/runs?per_page=10`,
    )
    return (response.workflow_runs ?? []).map((run) => ({
      profileId: this.profile.id,
      repoFullName: repo,
      id: String(run.id),
      name: run.name,
      branch: run.head_branch,
      event: run.event,
      status: mapRunStatus(run),
      createdAt: run.created_at,
      updatedAt: run.updated_at,
      webUrl: run.html_url,
    }))
  }

  async getRepo(repo: string): Promise<RepoSummary> {
    const [owner, name] = splitFullName(repo)
    return mapRepo(await this.request<GhRepo>(`/repos/${owner}/${name}`), this.profile.id)
  }

  async getIssue(repo: string, number: number): Promise<IssueDetail> {
    const [owner, name] = splitFullName(repo)
    const issue = await this.request<GhIssue>(`/repos/${owner}/${name}/issues/${number}`)
    const comments = await this.request<Array<{ id: number; user?: { login: string }; body: string; created_at: string }>>(
      `/repos/${owner}/${name}/issues/${number}/comments?per_page=50`,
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
    const pull = await this.request<GhPull>(`/repos/${owner}/${name}/pulls/${number}`)
    let checkState: CheckState = 'unknown'
    if (pull.head?.sha) {
      try {
        const status = await this.request<{ state: string }>(`/repos/${owner}/${name}/commits/${pull.head.sha}/status`)
        checkState =
          status.state === 'success' ? 'success' : status.state === 'failure' ? 'failure' : status.state === 'pending' ? 'pending' : 'unknown'
      } catch {
        // checks can be disabled / unavailable
      }
    }
    let comments: Array<{ id: number; user?: { login: string }; body: string; created_at: string }> = []
    try {
      comments = await this.request(`/repos/${owner}/${name}/issues/${number}/comments?per_page=50`)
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
