import React, { useState } from 'react'
import type { ForgeProfile, IssueDetail, PullDetail } from '../../shared/types'
import { appActions, profileFor, useAppState, type HomeView } from '../stores/appStore'
import { relativeTime, withAlpha } from '../utils/format'
import { Avatar, Button, Icon, Markdown, Spinner, StatusDot } from './ui'

const CommentCard = ({ author, body, createdAt }: { author?: string; body: string; createdAt: string }): React.ReactElement => (
  <div className="rounded-xl border border-[#1a222c] bg-[#0e1319] p-3">
    <p className="mb-1 flex items-center justify-between text-[13px] text-slate-500">
      <span className="font-semibold text-slate-300">{author ?? 'someone'}</span>
      <span>{relativeTime(createdAt)}</span>
    </p>
    <Markdown text={body} />
  </div>
)

const Composer = ({ detail }: { detail: IssueDetail | PullDetail }): React.ReactElement => {
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const send = async (): Promise<void> => {
    if (!body.trim() || sending) return
    setSending(true)
    const ok = await appActions.commentIssue(detail, body.trim())
    setSending(false)
    if (ok) setBody('')
  }
  return (
    <div className="mt-2 rounded-xl border border-[#243040] bg-[#0b0f14] p-2.5">
      <textarea
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder="Write a comment…"
        rows={3}
        className="w-full resize-none rounded-lg border border-[#243040] bg-[#0f141a] p-3 text-[16px] text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
      />
      <div className="mt-1.5 flex justify-end">
        <Button variant="primary" disabled={!body.trim() || sending} onClick={() => void send()}>
          {sending ? <Spinner className="h-3 w-3" /> : <Icon name="comment" size={15} />} Send
        </Button>
      </div>
    </div>
  )
}

const DetailHeader = ({
  title,
  repoFullName,
  number,
  state,
  author,
  updatedAt,
  labels,
  profile,
  webUrl,
  extra,
}: {
  title: string
  repoFullName: string
  number: number
  state: string
  author?: string
  updatedAt: string
  labels: Array<{ name: string; color?: string }>
  profile?: ForgeProfile
  webUrl: string
  extra?: React.ReactNode
}): React.ReactElement => {
  const secondary = profile?.secondaryColor ?? '#e2e8f0'
  return (
    <div
      className="shrink-0 border-b px-3 py-2.5"
      style={{
        backgroundColor: profile?.primaryColor ?? '#0e1319',
        color: secondary,
        borderColor: withAlpha(secondary, 0.18),
      }}
    >
      <div className="flex items-start gap-2.5">
        <Avatar
          label={profile?.username ?? profile?.label ?? '??'}
          size={36}
          background={withAlpha(secondary, 0.18)}
          color={secondary}
        />
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-[20px] font-bold leading-snug">{title}</p>
          <p className="truncate text-[13px] opacity-80">
            {repoFullName} · #{number} · {author ?? 'someone'} · {relativeTime(updatedAt)}
          </p>
        </div>
        <span
          className="rounded-full px-2 py-0.5 text-[11px] font-bold uppercase"
          style={{ backgroundColor: withAlpha(secondary, 0.18) }}
        >
          {state}
        </span>
      </div>
      {(labels.length > 0 || extra) && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          {labels.map((label) => (
            <span
              key={`${label.name}:${label.color}`}
              className="rounded-full px-1.5 py-0.5 text-[11px] font-medium"
              style={{ backgroundColor: withAlpha(secondary, 0.16) }}
            >
              {label.name}
            </span>
          ))}
          {extra}
        </div>
      )}
      <div className="mt-1.5 flex items-center gap-2">
        <button
          className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[14px] font-semibold active:bg-black/20"
          style={{ backgroundColor: withAlpha(secondary, 0.12) }}
          onClick={() => appActions.openUrl(webUrl)}
        >
          <Icon name="external" size={13} /> Open on host
        </button>
        <span className="truncate text-[11px] opacity-60">{webUrl}</span>
      </div>
    </div>
  )
}

export const IssueDetailView = ({ view }: { view: Extract<HomeView, { kind: 'issue' }> }): React.ReactElement => {
  const state = useAppState()
  const key = `${view.profileId}:${view.repoFullName}:${view.number}`
  const detail = state.issueDetails[key]
  const profile = profileFor(state.profiles, view.profileId)
  if (!detail) {
    return (
      <p className="flex items-center gap-2 px-3 py-4 text-[14px] text-slate-500">
        <Spinner className="h-3.5 w-3.5" /> Loading issue…
      </p>
    )
  }
  return (
    <div className="flex h-full flex-col">
      <DetailHeader
        title={detail.title}
        repoFullName={detail.repoFullName}
        number={detail.number}
        state={detail.state}
        author={detail.author}
        updatedAt={detail.updatedAt}
        labels={detail.labels}
        profile={profile}
        webUrl={detail.webUrl}
      />
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
        {detail.body && (
          <div className="rounded-xl border border-[#1a222c] bg-[#0e1319] p-3">
            <Markdown text={detail.body} />
          </div>
        )}
        {detail.commentItems.map((comment) => (
          <CommentCard key={comment.id} author={comment.author} body={comment.body} createdAt={comment.createdAt} />
        ))}
        {detail.commentItems.length === 0 && <p className="px-1 text-[13px] text-slate-600">No comments yet.</p>}
        <div className="flex gap-1.5">
          <Button
            variant={detail.state === 'open' ? 'danger' : 'success'}
            onClick={() => void appActions.setIssueState(detail, detail.state === 'open' ? 'closed' : 'open')}
          >
            <Icon name={detail.state === 'open' ? 'x' : 'check'} size={15} />
            {detail.state === 'open' ? 'Close issue' : 'Reopen issue'}
          </Button>
        </div>
        <Composer detail={detail} />
      </div>
    </div>
  )
}

export const PullDetailView = ({ view }: { view: Extract<HomeView, { kind: 'pull' }> }): React.ReactElement => {
  const state = useAppState()
  const key = `${view.profileId}:${view.repoFullName}:${view.number}`
  const detail = state.pullDetails[key]
  const profile = profileFor(state.profiles, view.profileId)
  if (!detail) {
    return (
      <p className="flex items-center gap-2 px-3 py-4 text-[14px] text-slate-500">
        <Spinner className="h-3.5 w-3.5" /> Loading pull request…
      </p>
    )
  }
  return (
    <div className="flex h-full flex-col">
      <DetailHeader
        title={detail.title}
        repoFullName={detail.repoFullName}
        number={detail.number}
        state={detail.merged ? 'merged' : detail.state}
        author={detail.author}
        updatedAt={detail.updatedAt}
        labels={detail.labels}
        profile={profile}
        webUrl={detail.webUrl}
        extra={
          <>
            <StatusDot state={detail.checkState} />
            <span className="text-[12px] opacity-75">checks {detail.checkState}</span>
            {detail.draft && <span className="text-[12px] font-semibold uppercase opacity-75">draft</span>}
          </>
        }
      />
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#1a222c] bg-[#0e1319] px-3 py-2.5 text-[13px] text-slate-400">
          <span className="flex items-center gap-1">
            <Icon name="branch" size={13} /> {detail.headBranch}
          </span>
          <Icon name="chevron" size={11} />
          <span>{detail.baseBranch}</span>
          {detail.additions !== undefined && <span className="text-emerald-400">+{detail.additions}</span>}
          {detail.deletions !== undefined && <span className="text-rose-400">-{detail.deletions}</span>}
          {detail.changedFiles !== undefined && <span>{detail.changedFiles} files</span>}
        </div>
        {detail.body && (
          <div className="rounded-xl border border-[#1a222c] bg-[#0e1319] p-3">
            <Markdown text={detail.body} />
          </div>
        )}
        {detail.commentItems.map((comment) => (
          <CommentCard key={comment.id} author={comment.author} body={comment.body} createdAt={comment.createdAt} />
        ))}
        <div className="flex gap-1.5">
          <Button
            variant={detail.state === 'open' ? 'danger' : 'success'}
            onClick={() => void appActions.setIssueState(detail, detail.state === 'open' ? 'closed' : 'open')}
          >
            <Icon name={detail.state === 'open' ? 'x' : 'check'} size={15} />
            {detail.state === 'open' ? 'Close pull request' : 'Reopen pull request'}
          </Button>
        </div>
        <Composer detail={detail} />
      </div>
    </div>
  )
}
