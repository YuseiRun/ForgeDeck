import React, { useEffect, useState } from 'react'
import type { AppPreferences, TabId } from '../../shared/types'
import { request } from '../lib/deskthing'
import { appActions, avatarFor, canGoForward, currentView, profileFor, useAppState } from '../stores/appStore'
import { withAlpha } from '../utils/format'
import { Avatar, Button, Icon, IconButton, Pill, Spinner } from './ui'

const TAB_TITLES: Record<TabId, string> = {
  home: 'ForgeDeck',
  inbox: 'Inbox',
  accounts: 'Accounts',
  settings: 'Settings',
}

const viewTitle = (view: ReturnType<typeof currentView>): string | undefined => {
  if (!view) return undefined
  if (view.kind === 'editor') return view.profileId ? 'Edit account' : 'Add account'
  if (view.kind === 'notification') return view.notification.title
  return view.title
}

const ProfileMenu = (): React.ReactElement => {
  const state = useAppState()
  const [open, setOpen] = useState(false)
  const view = currentView(state)

  const activeProfileId = (() => {
    if (!view) return undefined
    if (view.kind === 'notification') return view.notification.profileId
    if (view.kind === 'editor') return view.profileId
    return view.profileId === 'all' ? undefined : view.profileId
  })()
  const activeProfile = profileFor(state.profiles, activeProfileId)
  const info = activeProfile ? state.profileInfos[activeProfile.id] : undefined
  const avatarUrl = activeProfile ? avatarFor(activeProfile, info) : state.preferences.globalAvatar
  const primary = activeProfile?.primaryColor ?? state.preferences.allPrimaryColor
  const secondary = activeProfile?.secondaryColor ?? state.preferences.allSecondaryColor

  const unread = state.notifications.filter((notification) => notification.unread)
  const unreadProfiles = [...new Set(unread.map((notification) => notification.profileId))]
  const bubbleProfile = unreadProfiles.length === 1 ? profileFor(state.profiles, unreadProfiles[0]) : undefined
  const bubblePrimary = bubbleProfile?.primaryColor ?? state.preferences.allPrimaryColor
  const bubbleSecondary = bubbleProfile?.secondaryColor ?? state.preferences.allSecondaryColor

  return (
    <>
      <button
        aria-label="Current profile"
        onClick={() => setOpen((value) => !value)}
        className="relative mr-1 h-14 w-14 shrink-0 rounded-full"
      >
        {avatarUrl ? (
          <Avatar url={avatarUrl} label={activeProfile?.username ?? activeProfile?.label ?? 'All'} size={56} background={primary} color={secondary} ringPrimary={primary} ringSecondary={secondary} />
        ) : (
          <span
            className="flex h-14 w-14 items-center justify-center rounded-full"
            style={{ backgroundColor: primary, color: secondary }}
          >
            <Icon name={activeProfile ? 'user' : 'grid'} size={26} />
          </span>
        )}
        {unread.length > 0 && (
          <span
            className="absolute -right-0.5 -top-0.5 flex h-6 min-w-[24px] items-center justify-center rounded-full px-1 text-[13px] font-bold"
            style={{ backgroundColor: bubblePrimary, color: bubbleSecondary }}
          >
            {unread.length > 99 ? '99+' : unread.length}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex flex-col" style={{ backgroundColor: primary, color: secondary }}>
          <div className="flex h-12 shrink-0 items-center gap-1 px-2">
            <button
              aria-label="Close menu"
              onClick={() => setOpen(false)}
              className="flex h-10 w-10 items-center justify-center rounded-lg active:bg-black/20"
            >
              <Icon name="back" size={26} />
            </button>
            <span className="text-[18px] font-semibold">Menu</span>
          </div>

          <div className="flex items-center gap-3 px-4 pb-2 pt-1">
            {avatarUrl ? (
              <Avatar url={avatarUrl} label={activeProfile?.username ?? activeProfile?.label ?? 'All'} size={64} background={primary} color={secondary} ringPrimary={primary} ringSecondary={secondary} />
            ) : (
              <span className="flex h-16 w-16 items-center justify-center rounded-full" style={{ backgroundColor: withAlpha(secondary, 0.18) }}>
                <Icon name={activeProfile ? 'user' : 'grid'} size={32} />
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate text-[24px] font-bold leading-tight">{activeProfile?.label ?? 'All Profiles'}</p>
              <p className="truncate text-[14px] opacity-80">
                {activeProfile ? activeProfile.serverUrl : `${state.profiles.length} account${state.profiles.length === 1 ? '' : 's'} merged`}
              </p>
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-3 p-3">
            <button
              className="flex flex-1 items-center gap-4 rounded-2xl border px-5 text-left active:opacity-80"
              style={{ borderColor: withAlpha(secondary, 0.25), backgroundColor: withAlpha(secondary, 0.1) }}
              onClick={() => {
                setOpen(false)
                appActions.switchToGrid()
              }}
            >
              <Icon name="grid" size={48} />
              <span className="min-w-0">
                <span className="block text-[26px] font-bold leading-tight">Switch profile</span>
                <span className="block text-[15px] opacity-75">Back to the account grid</span>
              </span>
            </button>

            <button
              className="flex flex-1 items-center gap-4 rounded-2xl border px-5 text-left active:opacity-80"
              style={{ borderColor: withAlpha(secondary, 0.25), backgroundColor: withAlpha(secondary, 0.1) }}
              onClick={() => {
                setOpen(false)
                appActions.openNotifications()
              }}
            >
              <Icon name="bell" size={48} />
              <span className="min-w-0 flex-1">
                <span className="block text-[26px] font-bold leading-tight">Notifications</span>
                <span className="block text-[15px] opacity-75">
                  {unread.length > 0 ? `${unread.length} unread` : 'All caught up'}
                </span>
              </span>
              {unread.length > 0 && (
                <span
                  className="flex h-10 min-w-10 items-center justify-center rounded-full px-2 text-[17px] font-bold"
                  style={{ backgroundColor: bubblePrimary, color: bubbleSecondary }}
                >
                  {unread.length > 99 ? '99+' : unread.length}
                </span>
              )}
            </button>
          </div>
        </div>
      )}
    </>
  )
}

const TABS: Array<{ id: TabId; icon: string; label: string }> = [
  { id: 'home', icon: 'grid', label: 'Home' },
  { id: 'inbox', icon: 'bell', label: 'Inbox' },
  { id: 'accounts', icon: 'user', label: 'Accounts' },
  { id: 'settings', icon: 'gear', label: 'Settings' },
]

const TabButtons = (): React.ReactElement => {
  const { tab, notifications, preferences } = useAppState()
  const unread = notifications.filter((notification) => notification.unread).length
  const hideLabels = preferences.hideTabLabels
  return (
    <nav className="flex shrink-0 items-center gap-1.5">
      {TABS.map((entry) => {
        const active = tab === entry.id
        return (
          <button
            key={entry.id}
            aria-label={entry.label}
            onClick={() => appActions.setTab(entry.id)}
            className={`flex h-12 flex-col items-center justify-center rounded-lg ${
              hideLabels ? 'w-12' : 'w-[54px] gap-0.5'
            } ${active ? 'bg-white/10 text-sky-400' : 'text-slate-500 active:bg-white/5'}`}
          >
            <span className="relative">
              <Icon name={entry.icon} size={hideLabels ? 24 : 22} />
              {entry.id === 'inbox' && unread > 0 && (
                <span className="absolute -right-2 -top-1.5 min-w-[16px] rounded-full bg-rose-500 px-1 text-center text-[10px] font-bold leading-4 text-white">
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </span>
            {!hideLabels && <span className="text-[9px] font-semibold leading-none">{entry.label}</span>}
          </button>
        )
      })}
    </nav>
  )
}

export const TopBar = (): React.ReactElement => {
  const state = useAppState()
  const current = currentView(state)
  const contextProfile = state.context?.profileId ? profileFor(state.profiles, state.context.profileId) : undefined
  const title = viewTitle(current) ?? TAB_TITLES[state.tab]

  return (
    <header className="relative flex h-16 shrink-0 items-center gap-2 border-b border-[#1a222c] bg-[#0b0f14] px-2">
      {current ? (
        <>
          <IconButton icon="back" label="Back" onClick={appActions.back} />
          {canGoForward(state) && <IconButton icon="chevron" label="Forward" onClick={appActions.forward} />}
          <p className="min-w-0 flex-1 truncate text-[18px] font-semibold text-slate-100">{title}</p>
        </>
      ) : (
        <>
          {canGoForward(state) && <IconButton icon="chevron" label="Forward" onClick={appActions.forward} />}
          <div className="flex min-w-0 flex-1 items-center gap-2 pl-1">
            <span className="shrink-0 text-[18px] font-bold tracking-tight text-slate-100">{TAB_TITLES[state.tab]}</span>
            {state.tab === 'home' && state.context && (
              <span
                className="flex min-w-0 max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[18px] font-bold"
                style={{
                  borderColor: withAlpha(contextProfile?.primaryColor ?? '#64748b', 0.55),
                  backgroundColor: withAlpha(contextProfile?.primaryColor ?? '#64748b', 0.16),
                  color: '#e2e8f0',
                }}
              >
                <Icon name="branch" size={16} className="shrink-0" />
                <span className="min-w-0 truncate">{state.context.name}</span>
              </span>
            )}
          </div>
        </>
      )}
      <TabButtons />
      <div className="mx-0.5 h-7 w-px shrink-0 bg-[#1e2733]" />
      {state.paused && (
        <Pill color="#eab308">
          <Icon name="pause" size={11} /> paused
        </Pill>
      )}
      <IconButton icon="refresh" label="Refresh" onClick={() => void appActions.refresh()} />
      <ProfileMenu />
    </header>
  )
}

export const Toast = (): React.ReactElement | null => {
  const { toast } = useAppState()
  if (!toast) return null
  const tone =
    toast.tone === 'error'
      ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
      : toast.tone === 'success'
        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
        : 'border-sky-500/40 bg-sky-500/15 text-sky-100'
  return (
    <div className="pointer-events-none absolute inset-x-3 bottom-4 z-30 flex justify-center">
      <div className={`max-w-[600px] rounded-lg border px-4 py-2.5 text-[15px] font-medium shadow-xl backdrop-blur ${tone}`}>
        {toast.text}
      </div>
    </div>
  )
}

export const ErrorBanner = (): React.ReactElement | null => {
  const { errors } = useAppState()
  if (errors.length === 0) return null
  return (
    <div className="mb-2 space-y-1 rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5">
      {errors.slice(0, 4).map((error, index) => (
        <p key={index} className="text-[12px] leading-snug text-amber-200">
          <span className="font-semibold">{error.label ?? 'Forge'}:</span> {error.message}
        </p>
      ))}
    </div>
  )
}

interface SettingsPayload {
  refreshInterval: number
  secretMode: 'file' | 'keyring'
  keyringAvailable: boolean
  projectDetection: boolean
  projectRoot: string
  insecureTlsDefault: boolean
  preferences: AppPreferences
}

export const SettingsView = (): React.ReactElement => {
  const state = useAppState()
  const [settings, setSettings] = useState<SettingsPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    request<SettingsPayload>('get', 'appSettings')
      .then(setSettings)
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)))
  }, [])

  const defaultProfileName = settings?.preferences.defaultProfileId
    ? state.profiles.find((profile) => profile.id === settings.preferences.defaultProfileId)?.label ?? 'Unknown profile'
    : 'None (grid)'

  const rows: Array<[string, string]> = settings
    ? [
        ['Default profile', defaultProfileName],
        ['Refresh interval', `${settings.refreshInterval} min`],
        ['Token storage', settings.secretMode === 'keyring' ? 'OS keyring' : 'App data file'],
        ['Keyring available', settings.keyringAvailable ? 'Yes' : 'No (file fallback)'],
        ['Shared avatar', settings.preferences.globalAvatar ? 'Set' : 'None'],
        ['Top bar labels', settings.preferences.hideTabLabels ? 'Hidden' : 'Shown'],
        ['Open notifications in browser', settings.preferences.openNotificationInBrowser ? 'On' : 'Off'],
        ['All Profiles colors', `${settings.preferences.allPrimaryColor} / ${settings.preferences.allSecondaryColor}`],
        ['Project detection', settings.projectDetection ? 'On' : 'Off'],
        ['Pinned project', settings.projectRoot || 'None'],
        ['Self-signed HTTPS', settings.insecureTlsDefault ? 'Allowed by default' : 'Not allowed by default'],
      ]
    : []

  return (
    <div className="space-y-2 p-2">
      <div className="rounded-xl border border-[#1a222c] bg-[#0e1319] p-3">
        <p className="text-[15px] font-semibold text-slate-100">App settings</p>
        <p className="mt-1 text-[14px] leading-snug text-slate-500">
          Managed in the DeskThing app on your computer. Accounts, colors and tokens can be edited there too.
        </p>
      </div>

      <div className="flex items-center justify-between gap-2 rounded-xl border border-[#1a222c] bg-[#0e1319] px-3 py-2.5">
        <div>
          <p className="text-[15px] font-semibold text-slate-100">Background work</p>
          <p className="text-[12px] text-slate-500">
            {state.paused ? 'Paused: no auto refresh or project detection.' : 'Running: auto refresh and project detection.'}
          </p>
        </div>
        <Button variant={state.paused ? 'success' : 'secondary'} onClick={() => appActions.setPaused(!state.paused)}>
          <Icon name={state.paused ? 'play' : 'pause'} size={15} /> {state.paused ? 'Resume' : 'Pause'}
        </Button>
      </div>

      <div className="flex items-center justify-between gap-2 rounded-xl border border-[#1a222c] bg-[#0e1319] px-3 py-2.5">
        <div>
          <p className="text-[15px] font-semibold text-slate-100">Zoom / font size</p>
          <p className="text-[12px] text-slate-500">Everything stays scrollable at any size.</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="secondary" onClick={() => appActions.setZoom(state.zoom - 10)} disabled={state.zoom <= 75}>
            <span className="text-[20px] leading-none">−</span>
          </Button>
          <span className="w-14 text-center text-[18px] font-bold text-slate-100">{state.zoom}%</span>
          <Button variant="secondary" onClick={() => appActions.setZoom(state.zoom + 10)} disabled={state.zoom >= 160}>
            <span className="text-[20px] leading-none">+</span>
          </Button>
        </div>
      </div>
      {settings ? (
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
      ) : error ? (
        <p className="px-1 text-[13px] text-rose-300">{error}</p>
      ) : (
        <p className="flex items-center gap-2 px-1 text-[13px] text-slate-500">
          <Spinner className="h-3.5 w-3.5" /> Loading settings…
        </p>
      )}
      <div className="rounded-xl border border-[#1a222c] bg-[#0e1319] p-3 text-[12px] leading-relaxed text-slate-500">
        Current project source: <span className="text-slate-300">{state.context?.source ?? 'none'}</span>
        {state.context && (
          <>
            <br />
            Path: <span className="break-all text-slate-300">{state.context.path}</span>
          </>
        )}
      </div>
      <Button variant="secondary" className="w-full" onClick={() => void appActions.refresh()}>
        <Icon name="refresh" size={15} /> Refresh forge data
      </Button>
    </div>
  )
}
