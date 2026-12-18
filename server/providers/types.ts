import type {
  ForgeProfile,
  ForgeUserProfile,
  IssueDetail,
  IssueSummary,
  NotificationItem,
  PipelineRun,
  PullDetail,
  PullSummary,
  RepoSummary,
} from '../../shared/types'

export interface AdapterContext {
  profile: ForgeProfile
  token?: string
}

/**
 * One adapter per forge API family. GitHub and Forgejo (which covers Codeberg)
 * each have an implementation. Everything returns the normalized shared types.
 */
export interface ForgeAdapter {
  readonly profile: ForgeProfile
  getProfile(): Promise<ForgeUserProfile>
  listRepos(): Promise<RepoSummary[]>
  listStarred(): Promise<RepoSummary[]>
  listIssues(repo?: string): Promise<IssueSummary[]>
  listPulls(repo?: string): Promise<PullSummary[]>
  listNotifications(): Promise<NotificationItem[]>
  listPipelines(repo: string): Promise<PipelineRun[]>
  getRepo(repo: string): Promise<RepoSummary>
  getIssue(repo: string, number: number): Promise<IssueDetail>
  getPull(repo: string, number: number): Promise<PullDetail>
  commentIssue(repo: string, number: number, body: string, kind?: 'issue' | 'pull'): Promise<void>
  setIssueState(repo: string, number: number, state: 'open' | 'closed', kind?: 'issue' | 'pull'): Promise<void>
  markNotificationRead(id: string): Promise<void>
  setStarred(repo: string, starred: boolean): Promise<void>
}

export const splitFullName = (fullName: string): [string, string] => {
  const [owner, name] = fullName.split('/')
  return [owner ?? '', name ?? '']
}
