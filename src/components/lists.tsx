import React, { useState } from 'react'
import type { NotificationItem } from '../../shared/types'
import { appActions, profileFor, useAppState, type NotificationView } from '../stores/appStore'
import { relativeTime, withAlpha } from '../utils/format'
import { ErrorBanner } from './shell'
import { Button, EmptyState, Icon, Skeleton } from './ui'

type CiStatus = 'success' | 'failure'

/** Works for notifications saved before ciStatus existed too. */
const ciStatusOf = (notification: NotificationItem): CiStatus | undefined =>
  notification.ciStatus ??
  (notification.title.startsWith('Pipeline failed')
    ? 'failure'
    : notification.title.startsWith('Pipeline passed')
      ? 'success'
      : undefined)

const CiMarker = ({ status, size = 9 }: { status: CiStatus; size?: number }): React.ReactElement => (
  <span
    className="flex shrink-0 items-center justify-center rounded-full bg-white"
    style={{ width: size === 9 ? 36 : 30, height: size === 9 ? 36 : 30 }}
  >
    {status === 'failure' ? (
      <Icon name="x" size={20} className="text-red-600" />
    ) : (
      <Icon name="check" size={20} className="text-green-600" />
    )}
  </span>
)

const CiTitle = ({ status, title }: { status: CiStatus; title: string }): React.ReactElement => {
  const [head, ...tail] = title.split(':')
  const rest = tail.join(':').trim()
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span
        className={`shrink-0 rounded px-1.5 py-0.5 text-[12px] font-bold uppercase text-white ${
          status === 'failure' ? 'bg-red-600' : 'bg-green-600'
        }`}
      >
        {head}
      </span>
      {rest && <span className="min-w-0 truncate">{rest}</span>}
    </span>
  )
}

export const InboxView = (): React.ReactElement => {
  const state = useAppState()
  const [unreadOnly, setUnreadOnly] = useState(false)
  let items = state.notifications
  if (unreadOnly) items = items.filter((notification) => notification.unread)
  const unread = state.notifications.filter((notification) => notification.unread).length
  const accounts = new Set(state.notifications.map((notification) => notification.profileId)).size

  return (
    <div className="p-2">
      <ErrorBanner />
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-[14px] text-slate-500">
          {unread} unread across {accounts} {accounts === 1 ? 'account' : 'accounts'}
        </p>
        <div className="flex shrink-0 gap-1.5">
          <Button variant="secondary" disabled={unread === 0} onClick={() => void appActions.markAllNotificationsRead()}>
            <Icon name="check" size={15} /> Mark all read
          </Button>
          <Button variant={unreadOnly ? 'primary' : 'secondary'} onClick={() => setUnreadOnly((value) => !value)}>
            {unreadOnly ? 'Unread only' : 'Show unread only'}
          </Button>
        </div>
      </div>

      {state.loading.notifications && items.length === 0 ? (
        <Skeleton />
      ) : (
        <div className="space-y-1.5">
          {items.map((notification) => {
            const profile = profileFor(state.profiles, notification.profileId)
            const primary = profile?.primaryColor ?? state.preferences.allPrimaryColor
            const secondary = profile?.secondaryColor ?? state.preferences.allSecondaryColor
            const ciStatus = ciStatusOf(notification)
            return (
              <div
                key={`${notification.profileId}:${notification.id}`}
                onClick={() => appActions.openNotification(notification)}
                className="flex w-full items-start gap-2.5 rounded-xl border p-2.5 text-left active:opacity-90"
                style={{ backgroundColor: primary, color: secondary, borderColor: withAlpha(secondary, 0.18) }}
              >
                {ciStatus ? (
                  <CiMarker status={ciStatus} />
                ) : (
                  <span
                    className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: secondary, opacity: notification.unread ? 1 : 0.25 }}
                  />
                )}
                <div className="min-w-0 flex-1">
                  {ciStatus ? (
                    <CiTitle status={ciStatus} title={notification.title} />
                  ) : (
                    <p className={`truncate text-[17px] leading-snug ${notification.unread ? 'font-semibold' : 'opacity-75'}`}>
                      {notification.title}
                    </p>
                  )}
                  <p className="truncate text-[13px] opacity-75">
                    {notification.repoFullName ?? profile?.label ?? 'Forge'} ·{' '}
                    {notification.reason ?? notification.type ?? 'update'} · {relativeTime(notification.updatedAt)}
                  </p>
                </div>
                <Icon name="chevron" size={18} className="mt-1 shrink-0 opacity-60" />
              </div>
            )
          })}
        </div>
      )}

      {!state.loading.notifications && items.length === 0 && (
        <EmptyState icon="bell" title="Inbox zero" hint="Notifications from all of your forge accounts land here." />
      )}
    </div>
  )
}

export const NotificationDetailView = ({
  view,
}: {
  view: Extract<NotificationView, { kind: 'notification' }>
}): React.ReactElement => {
  const state = useAppState()
  const live: NotificationItem =
    state.notifications.find(
      (notification) =>
        notification.profileId === view.notification.profileId && notification.id === view.notification.id,
    ) ?? view.notification
  const profile = profileFor(state.profiles, live.profileId)
  const primary = profile?.primaryColor ?? state.preferences.allPrimaryColor
  const secondary = profile?.secondaryColor ?? state.preferences.allSecondaryColor
  const repo = state.repos.find((entry) => entry.fullName.toLowerCase() === live.repoFullName?.toLowerCase())
  const ciStatus = ciStatusOf(live)

  const rows: Array<[string, string]> = [
    ['Account', profile?.label ?? 'Unknown account'],
    ['Repository', live.repoFullName ?? 'n/a'],
    ['Type', live.type ?? 'notification'],
    ['Reason', live.reason ?? 'update'],
    ['Updated', new Date(live.updatedAt).toLocaleString()],
    ['Status', live.unread ? 'unread' : 'read'],
  ]

  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 px-3 py-3" style={{ backgroundColor: primary, color: secondary }}>
        <p className="text-[13px] font-semibold uppercase tracking-wide opacity-75">
          {live.type ?? 'notification'} · {live.reason ?? 'update'}
        </p>
        <div className="mt-1 flex items-center gap-2">
          {ciStatus && <CiMarker status={ciStatus} />}
          <div className="min-w-0">
            {ciStatus ? (
              <CiTitle status={ciStatus} title={live.title} />
            ) : (
              <p className="text-[22px] font-bold leading-snug">{live.title}</p>
            )}
          </div>
        </div>
        <p className="mt-1 text-[14px] opacity-80">
          {live.repoFullName ?? profile?.label} · {relativeTime(live.updatedAt)}
        </p>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
        <div className="flex flex-wrap gap-1.5">
          {live.unread && (
            <Button variant="success" onClick={() => void appActions.markNotificationRead(live)}>
              <Icon name="check" size={15} /> Mark read
            </Button>
          )}
          {repo && (
            <Button
              variant="primary"
              onClick={() => {
                appActions.setTab('home')
                appActions.openRepo(repo)
              }}
            >
              <Icon name="repo" size={15} /> Open repo
            </Button>
          )}
          {live.webUrl && (
            <Button variant="secondary" onClick={() => appActions.openUrl(live.webUrl)}>
              <Icon name="external" size={15} /> Open on host
            </Button>
          )}
        </div>

        <div className="overflow-hidden rounded-xl border border-[#1a222c]">
          {rows.map(([label, value], index) => (
            <div
              key={label}
              className={`flex items-center justify-between gap-3 px-3 py-3 text-[15px] ${index % 2 ? 'bg-[#0b0f14]' : 'bg-[#0e1319]'}`}
            >
              <span className="text-slate-400">{label}</span>
              <span className="truncate font-medium text-slate-200">{value}</span>
            </div>
          ))}
        </div>

        <p className="px-1 text-[13px] leading-relaxed text-slate-500">
          Tapping a notification in the inbox also opens it in the browser on the DeskThing host when that setting is on
          (default). You can turn that off in Settings.
        </p>
      </div>
    </div>
  )
}
