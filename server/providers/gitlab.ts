import type {
  CheckState,
  ForgeLabel,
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

interface GlUser {
  username: string
  name?: string
  avatar_url?: string
  web_url?: string
  bio?: string
  followers?: number
  following?: number
}

interface GlProject {
  id: number
  name: string
  path: string
  path_with_namespace: string
  description: string | null
  visibility?: string
  star_count: number
  forks_count: number
  open_issues_count: number
  default_branch: string | null
  web_url: string
  http_url_to_repo: string
  ssh_url_to_repo: string
  last_activity_at: string
  archived: boolean
}

interface GlIssue {
  iid: number
  title: string
  state: string
  author?: { username: string }
  labels?: Array<string | { name: string; color?: string }>
  user_notes_count?: number
  created_at: string
  updated_at: string
  web_url: string
  description?: string | null
  references?: { full?: string }
}

interface GlMr extends GlIssue {
  source_branch?: string
  target_branch?: string
  draft?: boolean
  merged_at?: string | null
  head_pipeline?: { status?: string }
}

interface GlNote {
  id: number
  body: string
  author?: { username: string }
  created_at: string
}

interface GlTodo {
  id: number
  project?: { path_with_namespace: string; web_url?: string }
  target?: { title?: string }
  target_type?: string
  action_name?: string
  target_url?: string
  body?: string
  state: string
  created_at: string
  updated_at?: string
}

interface GlPipeline {
  id: number
  status: string
  ref?: string
  source?: string
  web_url?: string
  created_at: string
  updated_at?: string
}

const PAGE_SIZE = 50
const MAX_REPO_PAGES = 3
const MAX_LIST_PAGES = 2

const normalizeLabels = (labels: GlIssue['labels']): ForgeLabel[] =>
  (labels ?? []).map((label) =>
    typeof label === 'string' ? { name: label } : { name: label.name, color: label.color?.replace('#', '') },
  )

const repoFromWebUrl = (url: string): string => {
  try {
    return new URL(url).pathname.split('/-/')[0].replace(/^\/+|\/+$/g, '')
  } catch {
    return ''
  }
}

const repoOf = (entry: GlIssue): string =>
  entry.references?.full?.split('#')[0] ?? repoFromWebUrl(entry.web_url)

const mapRepo = (project: GlProject, profileId: string): RepoSummary => ({
  profileId,
  provider: 'gitlab',
  owner: project.path_with_namespace.split('/').slice(0, -1).join('/'),
  name: project.name,
  fullName: project.path_with_namespace,
  description: project.description,
  private: project.visibility !== 'public',
  fork: false,
  archived: project.archived,
  stars: project.star_count,
  forks: project.forks_count,
  openIssues: project.open_issues_count,
  language: null,
  defaultBranch: project.default_branch ?? 'main',
  updatedAt: project.last_activity_at,
  pushedAt: project.last_activity_at,
  webUrl: project.web_url,
  cloneUrl: project.http_url_to_repo,
  sshUrl: project.ssh_url_to_repo,
})

const mapIssue = (issue: GlIssue, profileId: string, isPullRequest: boolean): IssueSummary => ({
  profileId,
  provider: 'gitlab',
  repoFullName: repoOf(issue),
  number: issue.iid,
  title: issue.title,
  state: issue.state === 'closed' || issue.state === 'merged' ? 'closed' : 'open',
  author: issue.author?.username,
  labels: normalizeLabels(issue.labels),
  comments: issue.user_notes_count ?? 0,
  createdAt: issue.created_at,
  updatedAt: issue.updated_at,
  webUrl: issue.web_url,
  isPullRequest,
})

const checkStateFromPipeline = (status?: string): CheckState => {
  switch (status) {
    case 'success':
      return 'success'
    case 'failed':
      return 'failure'
    case 'running':
    case 'pending':
    case 'created':
    case 'preparing':
    case 'waiting_for_resource':
      return 'pending'
    default:
      return 'unknown'
  }
}

const mapPull = (mr: GlMr, profileId: string): PullSummary => ({
  ...mapIssue(mr, profileId, true),
  draft: Boolean(mr.draft),
  merged: Boolean(mr.merged_at),
  headBranch: mr.source_branch ?? '',
  baseBranch: mr.target_branch ?? '',
  checkState: checkStateFromPipeline(mr.head_pipeline?.status),
})

const mapPipelineStatus = (status: string): PipelineStatus => {
  switch (status) {
    case 'success':
      return 'success'
    case 'failed':
      return 'failure'
    case 'running':
    case 'preparing':
      return 'in_progress'
    case 'pending':
    case 'created':
    case 'waiting_for_resource':
    case 'scheduled':
      return 'queued'
    case 'canceled':
      return 'cancelled'
    case 'skipped':
    case 'manual':
      return 'skipped'
    default:
      return 'unknown'
  }
}

export class GitlabAdapter implements ForgeAdapter {
  readonly profile: AdapterContext['profile']
  private readonly token?: string
  private readonly apiBase: string

  constructor({ profile, token }: AdapterContext) {
    this.profile = profile
    this.token = token
    this.apiBase = (profile.apiUrl || `${profile.serverUrl}/api/v4`).replace(/\/+$/, '')
  }

  private request<T>(path: string, init: { method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; body?: unknown } = {}) {
    const url = path.startsWith('http') ? path : `${this.apiBase}${path}`
    return forgeRequest<T>(url, {
      ...init,
      provider: 'gitlab',
      token: this.token,
      insecureTls: this.profile.insecureTls,
    })
  }

  private async paginate<T>(path: string, maxPages: number): Promise<T[]> {
    const items: T[] = []
    const separator = path.includes('?') ? '&' : '?'
    for (let page = 1; page <= maxPages; page += 1) {
      const batch = await this.request<T[]>(`${path}${separator}page=${page}&per_page=${PAGE_SIZE}`)
      if (!Array.isArray(batch) || batch.length === 0) break
      items.push(...batch)
      if (batch.length < PAGE_SIZE) break
    }
    return items
  }

  private projectId(fullName: string): string {
    return encodeURIComponent(fullName)
  }

  async getProfile(): Promise<ForgeUserProfile> {
    const user = await this.request<GlUser>('/user')
    return {
      profileId: this.profile.id,
      login: user.username,
      name: user.name,
      avatarUrl: user.avatar_url,
      bio: user.bio,
      followers: user.followers,
      following: user.following,
      webUrl: user.web_url ?? this.profile.serverUrl,
    }
  }

  async listRepos(): Promise<RepoSummary[]> {
    const projects = await this.paginate<GlProject>(
      '/projects?membership=true&order_by=updated_at&sort=desc',
      MAX_REPO_PAGES,
    )
    return projects.map((project) => mapRepo(project, this.profile.id))
  }

  async listStarred(): Promise<RepoSummary[]> {
    const projects = await this.paginate<GlProject>('/projects?starred=true', MAX_LIST_PAGES)
    return projects.map((project) => mapRepo(project, this.profile.id))
  }

  async listIssues(repo?: string): Promise<IssueSummary[]> {
    const path = repo
      ? `/projects/${this.projectId(repo)}/issues?state=opened&with_labels_details=true`
      : '/issues?scope=all&state=opened&with_labels_details=true'
    const issues = await this.paginate<GlIssue>(path, MAX_LIST_PAGES)
    return issues.map((issue) => mapIssue(issue, this.profile.id, false))
  }

  async listPulls(repo?: string): Promise<PullSummary[]> {
    const path = repo
      ? `/projects/${this.projectId(repo)}/merge_requests?state=opened&with_labels_details=true`
      : '/merge_requests?scope=all&state=opened&with_labels_details=true'
    const pulls = await this.paginate<GlMr>(path, MAX_LIST_PAGES)
    return pulls.map((pull) => mapPull(pull, this.profile.id))
  }

  async listNotifications(): Promise<NotificationItem[]> {
    let todos: GlTodo[] = []
    try {
      todos = await this.paginate<GlTodo>('/todos?state=pending', 2)
    } catch (error) {
      if (error instanceof ForgeHttpError && error.status === 404) return []
      throw error
    }
    return todos.map((todo) => ({
      profileId: this.profile.id,
      id: String(todo.id),
      repoFullName: todo.project?.path_with_namespace,
      title: todo.target?.title ?? todo.body ?? 'To-do',
      reason: todo.action_name,
      unread: todo.state === 'pending',
      updatedAt: todo.updated_at ?? todo.created_at,
      webUrl: todo.target_url,
      type:
        todo.target_type === 'MergeRequest' ? 'pull' : todo.target_type === 'Issue' ? 'issue' : 'other',
    }))
  }

  async listPipelines(repo: string): Promise<PipelineRun[]> {
    const pipelines = await this.request<GlPipeline[]>(
      `/projects/${this.projectId(repo)}/pipelines?per_page=10&order_by=updated_at&sort=desc`,
    )
    return (pipelines ?? []).map((pipeline) => ({
      profileId: this.profile.id,
      repoFullName: repo,
      id: String(pipeline.id),
      name: `${pipeline.source ?? 'Pipeline'} #${pipeline.id}`,
      branch: pipeline.ref,
      event: pipeline.source,
      status: mapPipelineStatus(pipeline.status),
      createdAt: pipeline.created_at,
      updatedAt: pipeline.updated_at,
      webUrl: pipeline.web_url,
    }))
  }

  async getRepo(repo: string): Promise<RepoSummary> {
    return mapRepo(await this.request<GlProject>(`/projects/${this.projectId(repo)}`), this.profile.id)
  }

  async getIssue(repo: string, number: number): Promise<IssueDetail> {
    const project = this.projectId(repo)
    const issue = await this.request<GlIssue>(`/projects/${project}/issues/${number}`)
    const notes = await this.request<GlNote[]>(`/projects/${project}/issues/${number}/notes?per_page=50&sort=asc`)
    return {
      ...mapIssue(issue, this.profile.id, false),
      body: issue.description ?? undefined,
      commentItems: (notes ?? []).map((note) => ({
        id: String(note.id),
        author: note.author?.username,
        body: note.body,
        createdAt: note.created_at,
      })),
    }
  }

  async getPull(repo: string, number: number): Promise<PullDetail> {
    const project = this.projectId(repo)
    const mr = await this.request<GlMr>(`/projects/${project}/merge_requests/${number}`)
    const notes = await this.request<GlNote[]>(
      `/projects/${project}/merge_requests/${number}/notes?per_page=50&sort=asc`,
    )
    return {
      ...mapPull(mr, this.profile.id),
      body: mr.description ?? undefined,
      commentItems: (notes ?? []).map((note) => ({
        id: String(note.id),
        author: note.author?.username,
        body: note.body,
        createdAt: note.created_at,
      })),
    }
  }

  async commentIssue(repo: string, number: number, body: string, kind: 'issue' | 'pull' = 'issue'): Promise<void> {
    const project = this.projectId(repo)
    const resource = kind === 'pull' ? 'merge_requests' : 'issues'
    await this.request(`/projects/${project}/${resource}/${number}/notes`, { method: 'POST', body: { body } })
  }

  async setIssueState(repo: string, number: number, state: 'open' | 'closed', kind: 'issue' | 'pull' = 'issue'): Promise<void> {
    const project = this.projectId(repo)
    const resource = kind === 'pull' ? 'merge_requests' : 'issues'
    await this.request(`/projects/${project}/${resource}/${number}`, {
      method: 'PUT',
      body: { state_event: state === 'closed' ? 'close' : 'reopen' },
    })
  }

  async markNotificationRead(id: string): Promise<void> {
    try {
      await this.request(`/todos/${id}/mark_as_done`, { method: 'POST' })
    } catch (error) {
      if (!(error instanceof ForgeHttpError) || (error.status !== 404 && error.status !== 405)) throw error
      await this.request(`/todos/${id}`, { method: 'DELETE' })
    }
  }

  async setStarred(repo: string, starred: boolean): Promise<void> {
    await this.request(`/projects/${this.projectId(repo)}/${starred ? 'star' : 'unstar'}`, { method: 'POST' })
  }
}
