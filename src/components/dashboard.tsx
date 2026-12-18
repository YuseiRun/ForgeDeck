import React, { useEffect, useState } from 'react'
import type { ForgeProfile, IssueSummary, PipelineRun, PullSummary, RepoSummary } from '../../shared/types'
import { appActions, profileFor, useAppState, type HomeView } from '../stores/appStore'
import { relativeTime, withAlpha } from '../utils/format'
import { ErrorBanner } from './shell'
import { EmptyState, Icon, Skeleton, StatusDot } from './ui'

type DashboardView = Extract<HomeView, { kind: 'profile' } | { kind: 'repo' }>
type DashTab = 'repos' | 'issues' | 'pulls' | 'pipelines'

const metaStyle = (profile?: ForgeProfile): React.CSSProperties => ({
  color: profile?.secondaryColor ?? '#94a3b8',
  opacity: 0.75,
})

const RowShell = ({
  profile,
  onClick,
  children,
}: {
  profile?: ForgeProfile
  onClick: () => void
  children: React.ReactNode
}): React.ReactElement => (
  <button
    onClick={onClick}
    className="flex w-full items-center gap-2.5 rounded-2xl border p-3 text-left active:opacity-90"
    style={
      profile
        ? {
            backgroundColor: profile.primaryColor,
            color: profile.secondaryColor,
            borderColor: withAlpha(profile.secondaryColor, 0.18),
          }
        : { backgroundColor: '#0e1319', color: '#e2e8f0', borderColor: '#1a222c' }
    }
  >
    {children}
  </button>
)

const RowIcon = ({ profile, icon, size = 20 }: { profile?: ForgeProfile; icon: string; size?: number }): React.ReactElement => (
  <span
    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
    style={{ backgroundColor: withAlpha(profile?.secondaryColor ?? '#ffffff', 0.15) }}
  >
    <Icon name={icon} size={size} />
  </span>
)

const LabelChips = ({ item, profile }: { item: IssueSummary; profile?: ForgeProfile }): React.ReactElement | null => {
  if (item.labels.length === 0) return null
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {item.labels.slice(0, 3).map((label) => (
        <span
          key={`${label.name}:${label.color}`}
          className="rounded-full px-1.5 py-0.5 text-[11px] font-medium leading-none"
          style={{
            backgroundColor: withAlpha(profile?.secondaryColor ?? '#ffffff', 0.16),
            color: profile?.secondaryColor ?? '#e2e8f0',
          }}
        >
          {label.name}
        </span>
      ))}
      {item.labels.length > 3 && <span className="text-[11px] opacity-70">+{item.labels.length - 3}</span>}
    </span>
  )
}

const RepoRow = ({ repo }: { repo: RepoSummary }): React.ReactElement => {
  const { profiles } = useAppState()
  const profile = profileFor(profiles, repo.profileId)
  return (
    <RowShell profile={profile} onClick={() => appActions.openRepo(repo)}>
      <RowIcon profile={profile} icon="repo" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[18px] font-bold">{repo.name}</span>
          {repo.private && <Icon name="lock" size={13} />}
        </span>
        <span className="block truncate text-[13px]" style={metaStyle(profile)}>
          {repo.description || `${repo.owner} · ${repo.language ?? 'code'}`}
        </span>
        <span className="mt-0.5 flex gap-2.5 text-[12px]" style={metaStyle(profile)}>
          <span>★ {repo.stars}</span>
          <span>{repo.openIssues} issues</span>
          <span>{repo.forks} forks</span>
          <span>{relativeTime(repo.updatedAt)}</span>
        </span>
      </span>
      <Icon name="chevron" size={18} className="shrink-0 opacity-60" />
    </RowShell>
  )
}

const ThreadRow = ({ item, onOpen }: { item: IssueSummary; onOpen: () => void }): React.ReactElement => {
  const { profiles } = useAppState()
  const profile = profileFor(profiles, item.profileId)
  const pull = item as PullSummary
  return (
    <RowShell profile={profile} onClick={onOpen}>
      <RowIcon profile={profile} icon={item.isPullRequest ? 'pull' : 'issue'} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[18px] font-semibold leading-snug">{item.title}</span>
        <span className="block truncate text-[12px]" style={metaStyle(profile)}>
          {item.repoFullName} · #{item.number} · {relativeTime(item.updatedAt)}
        </span>
        <LabelChips item={item} profile={profile} />
      </span>
      {item.isPullRequest ? (
        <span className="flex shrink-0 flex-col items-end gap-0.5">
          <StatusDot state={pull.checkState} />
          <span className="text-[12px] uppercase opacity-70">{pull.draft ? 'draft' : pull.merged ? 'merged' : 'open'}</span>
        </span>
      ) : (
        <span className="shrink-0 text-[12px] font-semibold uppercase opacity-70">{item.state}</span>
      )}
    </RowShell>
  )
}

const PipelineStatusIcon = ({ status }: { status: PipelineRun['status'] }): React.ReactElement => (
  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white">
    {status === 'failure' ? (
      <Icon name="x" size={20} className="text-red-600" />
    ) : status === 'success' ? (
      <span className="h-5 w-5 rounded-full bg-green-500" />
    ) : status === 'in_progress' || status === 'queued' ? (
      <span className="h-5 w-5 animate-spin rounded-full border-[3px] border-amber-500 border-t-transparent" />
    ) : (
      <span className="h-4 w-4 rounded-full bg-slate-400" />
    )}
  </span>
)

const PipelineRow = ({ run }: { run: PipelineRun }): React.ReactElement => {
  const { profiles } = useAppState()
  const profile = profileFor(profiles, run.profileId)
  return (
    <RowShell profile={profile} onClick={() => appActions.openUrl(run.webUrl)}>
      <PipelineStatusIcon status={run.status} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[17px] font-semibold leading-snug">{run.name}</span>
        <span className="block truncate text-[12px]" style={metaStyle(profile)}>
          {run.repoFullName}
          {run.branch ? ` · ${run.branch}` : ''} · {run.event ?? 'run'} · {relativeTime(run.updatedAt ?? run.createdAt)}
        </span>
      </span>
      <span className="shrink-0 text-[12px] font-semibold uppercase opacity-75">{run.status.replace('_', ' ')}</span>
    </RowShell>
  )
}

export const DashboardView = ({ view }: { view: DashboardView }): React.ReactElement => {
  const state = useAppState()
  const isRepo = view.kind === 'repo'
  const profile =
    view.kind === 'profile' && view.profileId !== 'all' ? profileFor(state.profiles, view.profileId) : undefined
  const repoKey = isRepo ? `${view.profileId}:${view.repoFullName}` : ''
  const repoData = isRepo ? state.repoData[repoKey] : undefined
  const repo = isRepo
    ? state.repos.find((entry) => entry.profileId === view.profileId && entry.fullName === view.repoFullName)
    : undefined

  const repos = isRepo ? (repo ? [repo] : []) : profile ? state.repos.filter((entry) => entry.profileId === profile.id) : state.repos
  const issues = isRepo
    ? repoData?.issues ?? []
    : profile
      ? state.issues.filter((entry) => entry.profileId === profile.id)
      : state.issues
  const pulls = isRepo
    ? repoData?.pulls ?? []
    : profile
      ? state.pulls.filter((entry) => entry.profileId === profile.id)
      : state.pulls
  const pipelines = isRepo ? repoData?.pipelines ?? [] : state.pipelines

  const [tab, setTab] = useState<DashTab>(isRepo ? 'issues' : 'repos')

  // Keep the CI view live while it is open: running pipelines update, and new
  // failures/successes are picked up by the server watcher.
  useEffect(() => {
    if (tab !== 'pipelines') return
    const timer = setInterval(() => {
      if (view.kind === 'repo') void appActions.loadPipelines(view.profileId, view.repoFullName)
      else void appActions.loadPipelines(view.profileId)
    }, 30_000)
    return () => clearInterval(timer)
  }, [tab, view])

  const tabs: Array<{ id: DashTab; label: string; count: number }> = [
    ...(isRepo ? [] : [{ id: 'repos' as DashTab, label: 'Repos', count: repos.length }]),
    { id: 'issues', label: 'Issues', count: issues.length },
    { id: 'pulls', label: 'PRs', count: pulls.length },
    { id: 'pipelines', label: 'CI', count: pipelines.length },
  ]

  const loading = {
    repos: Boolean(state.loading.repos),
    issues: isRepo ? Boolean(repoData?.loading) : Boolean(state.loading.issues),
    pulls: isRepo ? Boolean(repoData?.loading) : Boolean(state.loading.pulls),
    pipelines: isRepo ? Boolean(repoData?.loading) : Boolean(state.loading[`pipelines:${view.kind === 'profile' ? view.profileId : 'all'}`]),
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 gap-1 border-b border-[#161d25] bg-[#0b0f14] px-2 py-1.5">
        {tabs.map((entry) => (
          <button
            key={entry.id}
            onClick={() => setTab(entry.id)}
            className={`flex-1 rounded-lg py-2.5 text-[15px] font-semibold ${
              tab === entry.id ? 'bg-[#1a222d] text-slate-100' : 'text-slate-500'
            }`}
          >
            {entry.label} <span className="text-[12px] opacity-60">{entry.count}</span>
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        <ErrorBanner />
        {repoData?.errors?.map((error, index) => (
          <p key={index} className="mb-1 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[12px] text-amber-200">
            {error.label}: {error.message}
          </p>
        ))}

        {tab === 'repos' &&
          (loading.repos && repos.length === 0 ? (
            <Skeleton />
          ) : repos.length > 0 ? (
            <div className="space-y-1.5">
              {repos.map((entry) => (
                <RepoRow key={`${entry.profileId}:${entry.fullName}`} repo={entry} />
              ))}
            </div>
          ) : (
            <EmptyState icon="repo" title="No repositories" hint="Check the token scopes on this account, then refresh." />
          ))}

        {tab === 'issues' &&
          (loading.issues && issues.length === 0 ? (
            <Skeleton />
          ) : issues.length > 0 ? (
            <div className="space-y-1.5">
              {issues.map((entry) => (
                <ThreadRow key={`${entry.profileId}:${entry.repoFullName}:${entry.number}`} item={entry} onOpen={() => appActions.openIssue(entry)} />
              ))}
            </div>
          ) : (
            <EmptyState icon="issue" title="No open issues" hint={isRepo ? 'This repository has no open issues.' : 'Issues from your accounts show up here.'} />
          ))}

        {tab === 'pulls' &&
          (loading.pulls && pulls.length === 0 ? (
            <Skeleton />
          ) : pulls.length > 0 ? (
            <div className="space-y-1.5">
              {pulls.map((entry) => (
                <ThreadRow key={`${entry.profileId}:${entry.repoFullName}:${entry.number}`} item={entry} onOpen={() => appActions.openPull(entry)} />
              ))}
            </div>
          ) : (
            <EmptyState icon="pull" title="No open pull requests" hint={isRepo ? 'This repository has no open PRs.' : 'PRs from your accounts show up here.'} />
          ))}

        {tab === 'pipelines' &&
          (loading.pipelines && pipelines.length === 0 ? (
            <Skeleton />
          ) : pipelines.length > 0 ? (
            <div className="space-y-1.5">
              {pipelines.map((run) => (
                <PipelineRow key={`${run.profileId}:${run.repoFullName}:${run.id}`} run={run} />
              ))}
            </div>
          ) : (
            <EmptyState icon="pipeline" title="No pipeline runs" hint="Actions workflows from the most recently pushed repositories show up here." />
          ))}
      </div>
    </div>
  )
}
