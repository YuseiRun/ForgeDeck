import { DeskThing } from '@deskthing/server'
import { DESKTHING_EVENTS } from '@deskthing/types'
import type { AppSettings } from '@deskthing/types'
import type { AppBootstrap, CurrentProject, NotificationItem, ProfileDraft, RepoTarget, RequestMessage } from '../shared/types'
import { detectCurrentProject } from './context'
import { profileSettingId } from './constants'
import { isKeyringAvailable } from './secrets'
import { ForgeService } from './service'
import { SettingsManager } from './settings'
import { ProfileStore } from './store'

const store = new ProfileStore()
const service = new ForgeService(store)
let settings: SettingsManager
let currentProject: CurrentProject | null = null
let cancelTicker: (() => void) | undefined

// A transient DeskThing channel error must never take the app process down.
process.on('unhandledRejection', (reason) => {
  console.error('[ForgeDeck] Unhandled rejection (process kept alive):', reason)
})
process.on('uncaughtException', (error) => {
  console.error('[ForgeDeck] Uncaught exception (process kept alive):', error)
})

const pushProfiles = (): void => {
  DeskThing.send({ type: 'update', request: 'profiles', payload: store.getProfiles() })
}

const pushContext = (): void => {
  DeskThing.send({ type: 'update', request: 'context', payload: currentProject })
}

const detectContext = (): void => {
  try {
    currentProject = detectCurrentProject(settings.getProjectRoot())
    if (currentProject?.host) {
      const profile = store.findProfileByHost(currentProject.host)
      if (profile) currentProject.profileId = profile.id
    }
  } catch (error) {
    console.warn('[ForgeDeck] project detection failed:', error)
    currentProject = null
  }
}

const respond = (requestId: string | undefined, data: unknown): void => {
  if (!requestId) return
  DeskThing.send({ type: 'response', request: requestId, payload: { ok: true, data } })
}

const fail = (requestId: string | undefined, error: unknown): void => {
  const message = error instanceof Error ? error.message : String(error)
  console.error('[ForgeDeck] request failed:', error)
  if (!requestId) return
  DeskThing.send({ type: 'response', request: requestId, payload: { ok: false, error: message } })
}

const bootstrap = async (): Promise<AppBootstrap> => ({
  profiles: store.getProfiles(),
  activeProfileId: store.getActiveProfileId(),
  context: currentProject,
  secretInfo: { mode: store.getSecretMode(), keyringAvailable: await isKeyringAvailable() },
  preferences: settings.getPreferences(),
})

const handleGet = async (message: RequestMessage): Promise<void> => {
  const payload = (message.payload ?? {}) as Record<string, unknown>
  const requestId = typeof payload.__requestId === 'string' ? payload.__requestId : undefined
  try {
    switch (message.request) {
      case 'profiles':
        respond(requestId, await bootstrap())
        break
      case 'context':
        respond(requestId, currentProject)
        break
      case 'appSettings':
        respond(requestId, {
          refreshInterval: settings.getRefreshInterval(),
          secretMode: store.getSecretMode(),
          keyringAvailable: await isKeyringAvailable(),
          projectDetection: settings.isProjectDetectionEnabled(),
          projectRoot: settings.getProjectRoot() ?? '',
          insecureTlsDefault: settings.getInsecureTlsDefault(),
          preferences: settings.getPreferences(),
        })
        break
      case 'repos':
        respond(requestId, await service.getRepos(payload.profileIds as string[] | undefined))
        break
      case 'issues':
        respond(
          requestId,
          await service.getIssues(payload.profileIds as string[] | undefined, payload.repo as RepoTarget | undefined),
        )
        break
      case 'pulls':
        respond(
          requestId,
          await service.getPulls(payload.profileIds as string[] | undefined, payload.repo as RepoTarget | undefined),
        )
        break
      case 'notifications': {
        const bundle = await service.getNotifications(payload.profileIds as string[] | undefined)
        const merged = [...store.getCiNotifications(), ...bundle.items].sort((a, b) =>
          b.updatedAt.localeCompare(a.updatedAt),
        )
        respond(requestId, { items: merged, errors: bundle.errors })
        break
      }
      case 'pipelines':
        respond(
          requestId,
          await service.getPipelines(String(payload.profileId), payload.repoFullName ? String(payload.repoFullName) : undefined),
        )
        break
      case 'repo':
        respond(requestId, await service.getRepoDetail(String(payload.profileId), String(payload.repoFullName)))
        break
      case 'issue':
        respond(
          requestId,
          await service.getIssueDetail(String(payload.profileId), String(payload.repoFullName), Number(payload.number)),
        )
        break
      case 'pull':
        respond(
          requestId,
          await service.getPullDetail(String(payload.profileId), String(payload.repoFullName), Number(payload.number)),
        )
        break
      case 'profile':
        respond(requestId, await service.getProfileInfo(String(payload.profileId)))
        // getProfileInfo caches the avatar locally; the client needs the updated profile.
        pushProfiles()
        break
      default:
        throw new Error(`Unknown request: ${String(message.request)}`)
    }
  } catch (error) {
    fail(requestId, error)
  }
}

const handleSet = async (message: RequestMessage): Promise<void> => {
  const payload = (message.payload ?? {}) as Record<string, unknown>
  const requestId = typeof payload.__requestId === 'string' ? payload.__requestId : undefined
  try {
    switch (message.request) {
      case 'profile:save': {
        const draft = payload.draft as ProfileDraft
        if (!draft) throw new Error('Missing profile draft')
        const saved = await store.upsertProfile(draft, draft.token)
        if (draft.token) {
          void service
            .testProfile(draft)
            .then(async (result) => {
              if (result.ok && result.login) {
                await store.patchProfile(saved.id, {
                  username: result.login,
                  displayName: result.name,
                  avatarUrl: result.avatarUrl,
                })
                await settings.syncProfileSettings(store.getProfiles())
                pushProfiles()
              }
            })
            .catch(() => undefined)
        }
        void settings
          .syncProfileSettings(store.getProfiles())
          .catch((error) => console.error('[ForgeDeck] settings sync after save failed:', error))
        pushProfiles()
        respond(requestId, saved)
        break
      }
      case 'profile:delete': {
        const profileId = String(payload.profileId)
        await store.removeProfile(profileId)
        await settings.removeProfileSettings(profileId)
        await settings.clearDefaultProfile(profileId)
        pushProfiles()
        respond(requestId, true)
        break
      }
      case 'profile:reorder': {
        const ids = (payload.ids as string[]) ?? []
        store.reorder(ids)
        pushProfiles()
        respond(requestId, store.getProfiles())
        break
      }
      case 'profile:colors': {
        const profileId = String(payload.profileId)
        const patch: { primaryColor?: string; secondaryColor?: string } = {}
        if (typeof payload.primaryColor === 'string') patch.primaryColor = payload.primaryColor
        if (typeof payload.secondaryColor === 'string') patch.secondaryColor = payload.secondaryColor
        const profile = await store.patchProfile(profileId, patch)
        if (profile) await settings.syncProfileSettings([profile])
        pushProfiles()
        respond(requestId, profile)
        break
      }
      case 'profile:active': {
        store.setActiveProfileId(String(payload.profileId))
        respond(requestId, true)
        break
      }
      case 'profile:test': {
        const draft = payload.draft as ProfileDraft
        const profileId = payload.profileId as string | undefined
        const storedToken = profileId ? await store.getToken(profileId) : undefined
        respond(requestId, await service.testProfile(draft, storedToken))
        break
      }
      case 'notifications:readAll': {
        store.markAllCiNotificationsRead()
        await service.markAllNotificationsRead()
        pushNotifications()
        respond(requestId, true)
        break
      }
      case 'notification:read': {
        const notificationId = String(payload.id)
        if (notificationId.startsWith('ci:')) {
          store.markCiNotificationRead(notificationId)
          pushNotifications()
        } else {
          await service.markNotificationRead(String(payload.profileId), notificationId)
        }
        respond(requestId, true)
        break
      }
      case 'issue:comment':
        await service.comment(
          String(payload.profileId),
          String(payload.repoFullName),
          Number(payload.number),
          String(payload.body ?? ''),
          payload.kind === 'pull' ? 'pull' : 'issue',
        )
        respond(requestId, true)
        break
      case 'issue:state':
        await service.setIssueState(
          String(payload.profileId),
          String(payload.repoFullName),
          Number(payload.number),
          payload.state === 'closed' ? 'closed' : 'open',
          payload.kind === 'pull' ? 'pull' : 'issue',
        )
        respond(requestId, true)
        break
      case 'repo:star':
        await service.setStarred(String(payload.profileId), String(payload.repoFullName), Boolean(payload.starred))
        respond(requestId, true)
        break
      case 'settings:zoom': {
        await settings.setZoom(Number(payload.zoom))
        respond(requestId, true)
        break
      }
      case 'settings:pause': {
        await settings.setPaused(Boolean(payload.paused))
        respond(requestId, true)
        break
      }
      case 'open:url':
        DeskThing.openUrl(String(payload.url))
        respond(requestId, true)
        break
      case 'refresh':
        service.refresh(payload.profileIds as string[] | undefined)
        detectContext()
        pushContext()
        respond(requestId, true)
        break
      default:
        throw new Error(`Unknown request: ${String(message.request)}`)
    }
  } catch (error) {
    fail(requestId, error)
  }
}

let listenersRegistered = false
let tickerLastRun = 0
let checkingPipelines = false

const pushNotifications = (): void => {
  // The client re-fetches the merged list (remote + local CI notifications).
  DeskThing.send({ type: 'update', request: 'notifications', payload: null })
}

/**
 * Watches recent pipeline runs and turns newly completed ones into inbox
 * notifications. Runs older than an hour are treated as history so a fresh
 * install does not flood the inbox.
 */
const checkPipelineResults = async (): Promise<void> => {
  if (checkingPipelines) return
  checkingPipelines = true
  try {
    const profiles = store.getProfiles().filter((profile) => profile.enabled)
    if (profiles.length === 0) return
    const known = new Set(store.getNotifiedRuns())
    const fresh: NotificationItem[] = []
    const newKeys: string[] = []
    // Failures stay interesting for a day; successes only for the last hour.
    const failureCutoff = Date.now() - 24 * 60 * 60_000
    const successCutoff = Date.now() - 60 * 60_000

    for (const profile of profiles) {
      try {
        const bundle = await service.getPipelines(profile.id)
        for (const run of bundle.items) {
          if (run.status !== 'failure' && run.status !== 'success') continue
          const stamp = run.updatedAt ?? run.createdAt
          const key = `${run.profileId}:${run.repoFullName}:${run.id}:${stamp}`
          if (known.has(key)) continue
          known.add(key)
          newKeys.push(key)
          if (!stamp) continue
          const time = new Date(stamp).getTime()
          if (run.status === 'failure' ? time < failureCutoff : time < successCutoff) continue
          fresh.push({
            profileId: run.profileId,
            id: `ci:${key}`,
            repoFullName: run.repoFullName,
            title: `Pipeline ${run.status === 'success' ? 'passed' : 'failed'}: ${run.name}`,
            reason: run.branch ? `CI · ${run.branch}` : 'CI',
            unread: true,
            updatedAt: stamp,
            webUrl: run.webUrl,
            type: 'other',
            ciStatus: run.status === 'success' ? 'success' : 'failure',
          })
        }
      } catch (error) {
        console.warn(`[ForgeDeck] pipeline check failed for ${profile.label}:`, error)
      }
    }

    if (newKeys.length > 0) store.markRunsNotified(newKeys)
    if (fresh.length > 0) {
      const newest = fresh.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 3)
      store.addCiNotifications(newest)
      pushNotifications()
    }
  } finally {
    checkingPipelines = false
  }
}

const registerListeners = (): void => {
  if (listenersRegistered) return
  listenersRegistered = true
  DeskThing.on('get', (data) => {
    void handleGet(data as unknown as RequestMessage).catch((error) => console.error('[ForgeDeck] get failed:', error))
  })
  DeskThing.on('set', (data) => {
    void handleSet(data as unknown as RequestMessage).catch((error) => console.error('[ForgeDeck] set failed:', error))
  })
  DeskThing.on(DESKTHING_EVENTS.SETTINGS, (data) => {
    const payload = (data as { payload?: AppSettings }).payload
    if (!payload) return
    void settings
      .handleSettingsUpdate(payload)
      .catch((error) => console.error('[ForgeDeck] settings update failed:', error))
  })
}

const startTicker = (): void => {
  if (cancelTicker) return
  cancelTicker = DeskThing.setInterval(async () => {
    try {
      if (settings.isPaused()) return false
      const interval = settings.getRefreshInterval() * 60_000
      if (Date.now() - tickerLastRun >= interval) {
        tickerLastRun = Date.now()
        service.refresh()
        void checkPipelineResults()
      }
      detectContext()
      pushContext()
    } catch (error) {
      console.error('[ForgeDeck] tick failed:', error)
    }
    return false
  }, 30_000)
}

/**
 * Slow part of startup. Runs after the listeners are registered and never
 * rejects: a flaky DeskThing channel must not kill the app process.
 */
const initialize = async (): Promise<void> => {
  try {
    await store.load()
  } catch (error) {
    console.error('[ForgeDeck] could not load saved data:', error)
  }
  try {
    await settings.init()
  } catch (error) {
    console.error('[ForgeDeck] could not load settings:', error)
  }

  // Drop the per-account delete toggles from older versions; deletion now
  // lives in the "Manage accounts" settings block.
  try {
    const stale = store.getProfiles().map((profile) => profileSettingId(profile.id, 'delete'))
    if (stale.length > 0) await DeskThing.deleteSettings(stale)
  } catch (error) {
    console.warn('[ForgeDeck] could not clean up old delete settings:', error)
  }

  try {
    await store.setSecretMode(settings.getSecretMode())
  } catch (error) {
    console.error('[ForgeDeck] could not apply secret storage mode:', error)
  }

  service.setTtlMinutes(settings.getRefreshInterval())
  try {
    await settings.syncProfileSettings(store.getProfiles())
  } catch (error) {
    console.error('[ForgeDeck] could not sync settings:', error)
  }

  detectContext()
  void syncProfileAvatars()
  console.log('[ForgeDeck] Initialized')
}

/**
 * Profile pictures are fetched once at application start and stored with the
 * account, so the UI does not depend on a live forge call.
 */
const syncProfileAvatars = async (): Promise<void> => {
  const profiles = store.getProfiles().filter((profile) => profile.enabled)
  for (const profile of profiles) {
    try {
      service.refresh([profile.id])
      await service.getProfileInfo(profile.id)
    } catch (error) {
      console.warn(`[ForgeDeck] could not refresh profile picture for ${profile.label}:`, error)
    }
  }
  if (profiles.length > 0) pushProfiles()
}

const start = async (): Promise<void> => {
  console.log('[ForgeDeck] Starting')
  try {
    settings = new SettingsManager(store, {
      onProfilesChanged: () => {
        void settings
          .syncProfileSettings(store.getProfiles())
          .catch((error) => console.error('[ForgeDeck] profile settings sync failed:', error))
        pushProfiles()
      },
      onGlobalsChanged: () => {
        service.setTtlMinutes(settings.getRefreshInterval())
        detectContext()
        pushContext()
      },
    })
    registerListeners()
    startTicker()
    void initialize()
  } catch (error) {
    console.error('[ForgeDeck] start failed:', error)
  }
}

const stop = async (): Promise<void> => {
  console.log('[ForgeDeck] Stopping')
  cancelTicker?.()
  cancelTicker = undefined
}

DeskThing.on(DESKTHING_EVENTS.START, start)
DeskThing.on(DESKTHING_EVENTS.STOP, stop)
