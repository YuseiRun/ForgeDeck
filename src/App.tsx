import React, { useEffect, useRef } from 'react'
import type { TabId } from '../shared/types'
import { AccountEditor, AccountManager } from './components/accounts'
import { DashboardView } from './components/dashboard'
import { IssueDetailView, PullDetailView } from './components/details'
import { ProfileGrid } from './components/grid'
import { InboxView, NotificationDetailView } from './components/lists'
import { SettingsView, Toast, TopBar } from './components/shell'
import { appActions, currentView, useAppState, type View } from './stores/appStore'
import { resolveSwipe } from './utils/gestures'

const RootContent = ({ tab }: { tab: TabId }): React.ReactElement => {
  switch (tab) {
    case 'home':
      return <ProfileGrid />
    case 'inbox':
      return <InboxView />
    case 'accounts':
      return <AccountManager />
    case 'settings':
      return <SettingsView />
  }
}

const ViewContent = ({ view }: { view: View }): React.ReactElement => {
  switch (view.kind) {
    case 'profile':
      return <DashboardView key={`profile:${view.profileId}`} view={view} />
    case 'repo':
      return <DashboardView key={`repo:${view.profileId}:${view.repoFullName}`} view={view} />
    case 'issue':
      return <IssueDetailView key={`issue:${view.profileId}:${view.repoFullName}:${view.number}`} view={view} />
    case 'pull':
      return <PullDetailView key={`pull:${view.profileId}:${view.repoFullName}:${view.number}`} view={view} />
    case 'notification':
      return <NotificationDetailView key={`notification:${view.notification.profileId}:${view.notification.id}`} view={view} />
    case 'editor':
      return <AccountEditor key={view.profileId ?? 'new-account'} view={view} />
  }
}


const App: React.FC = () => {
  const state = useAppState()
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    void appActions.init()
  }, [])

  const handleTouchStart = (event: React.TouchEvent): void => {
    const target = event.target as HTMLElement
    if (target.closest('input, textarea, select, [data-no-swipe]')) {
      touchStart.current = null
      return
    }
    const touch = event.touches[0]
    touchStart.current = { x: touch.clientX, y: touch.clientY }
  }

  /** Swipe right to go back, swipe left to go forward. Edge swipes are extra forgiving. */
  const handleTouchEnd = (event: React.TouchEvent): void => {
    const start = touchStart.current
    touchStart.current = null
    if (!start) return
    const touch = event.changedTouches[0]
    const action = resolveSwipe(start, { x: touch.clientX, y: touch.clientY }, window.innerWidth)
    if (action === 'back') appActions.back()
    else if (action === 'forward') appActions.forward()
  }

  const view = currentView(state)
  const scale = state.zoom / 100

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#07090c]">
      <div
        className="relative flex h-full w-full flex-col overflow-hidden bg-[#07090c] text-slate-100"
        style={{ zoom: scale }}
      >
        <TopBar />
        <main className="min-h-0 flex-1 overflow-y-auto" onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
          {view ? <ViewContent view={view} /> : <RootContent tab={state.tab} />}
        </main>
        <Toast />
      </div>
    </div>
  )
}

export default App
