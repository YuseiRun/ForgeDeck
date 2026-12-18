/* eslint-disable @typescript-eslint/no-explicit-any */
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { SETTING_TYPES } from '@deskthing/types'
import type { AppSettings } from '@deskthing/types'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockState = vi.hoisted(() => ({
  saved: {} as Record<string, unknown>,
  settings: {} as Record<string, any>,
  setSettingsCalls: [] as Array<Record<string, any>>,
  saveSettingsCalls: [] as Array<Record<string, any>>,
}))

vi.mock('@deskthing/server', () => ({
  DeskThing: {
    getData: vi.fn(async () => mockState.saved),
    saveData: vi.fn((data: Record<string, unknown>) => {
      Object.assign(mockState.saved, data)
    }),
    initSettings: vi.fn(async (settings: Record<string, any>) => {
      Object.assign(mockState.settings, settings)
    }),
    getSettings: vi.fn(async () => mockState.settings),
    setSettings: vi.fn(async (settings: Record<string, any>) => {
      mockState.setSettingsCalls.push(settings)
      Object.assign(mockState.settings, settings)
    }),
    saveSettings: vi.fn((settings: Record<string, any>) => {
      mockState.saveSettingsCalls.push(settings)
      Object.assign(mockState.settings, settings)
    }),
    setSettingOptions: vi.fn(async () => undefined),
    deleteSettings: vi.fn(async () => {
      mockState.settings = {}
    }),
    on: vi.fn(),
  },
}))

import { ProfileStore } from '../store'
import { SettingsManager } from '../settings'
import { profileSettingId } from '../constants'

const makeManager = async (): Promise<{
  store: ProfileStore
  manager: SettingsManager
  onProfilesChanged: ReturnType<typeof vi.fn>
  onGlobalsChanged: ReturnType<typeof vi.fn>
}> => {
  const store = new ProfileStore()
  await store.load()
  const onProfilesChanged = vi.fn()
  const onGlobalsChanged = vi.fn()
  const manager = new SettingsManager(store, { onProfilesChanged, onGlobalsChanged })
  return { store, manager, onProfilesChanged, onGlobalsChanged }
}

const setting = (type: SETTING_TYPES, value: unknown, id: string) =>
  ({ id, label: id, type, value }) as any

beforeEach(() => {
  mockState.saved = {}
  mockState.settings = {}
  mockState.setSettingsCalls = []
  mockState.saveSettingsCalls = []
})

describe('SettingsManager', () => {
  it('creates an account from the desktop "new account" slot', async () => {
    const { store, manager, onProfilesChanged } = await makeManager()
    const payload = {
      newAccountProvider: setting(SETTING_TYPES.SELECT, 'forgejo', 'newAccountProvider'),
      newAccountLabel: setting(SETTING_TYPES.STRING, 'Homelab', 'newAccountLabel'),
      newAccountServerUrl: setting(SETTING_TYPES.STRING, 'http://192.168.1.XX:3000', 'newAccountServerUrl'),
      newAccountToken: setting(SETTING_TYPES.STRING, 'secret-token', 'newAccountToken'),
      newAccountPrimaryColor: setting(SETTING_TYPES.COLOR, '#123456', 'newAccountPrimaryColor'),
      newAccountSecondaryColor: setting(SETTING_TYPES.COLOR, '#ffffff', 'newAccountSecondaryColor'),
      newAccountConfirm: setting(SETTING_TYPES.BOOLEAN, true, 'newAccountConfirm'),
    } as unknown as AppSettings

    await manager.handleSettingsUpdate(payload)

    const profiles = store.getProfiles()
    expect(profiles).toHaveLength(1)
    expect(profiles[0]).toMatchObject({
      label: 'Homelab',
      provider: 'forgejo',
      serverUrl: 'http://192.168.1.XX:3000',
      primaryColor: '#123456',
      secondaryColor: '#ffffff',
    })
    await expect(store.getToken(profiles[0].id)).resolves.toBe('secret-token')
    expect(onProfilesChanged).toHaveBeenCalled()
    expect(mockState.setSettingsCalls.some((call) => call.newAccountConfirm?.value === false)).toBe(true)
  })

  it('does not create the same account twice', async () => {
    const { store, manager } = await makeManager()
    const payload = {
      newAccountLabel: setting(SETTING_TYPES.STRING, 'Only once', 'newAccountLabel'),
      newAccountConfirm: setting(SETTING_TYPES.BOOLEAN, true, 'newAccountConfirm'),
    } as unknown as AppSettings
    await manager.handleSettingsUpdate(payload)
    await manager.handleSettingsUpdate(payload)
    expect(store.getProfiles()).toHaveLength(1)
  })

  it('copies the shared avatar and keeps it when the source file disappears', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'forgedeck-avatar-'))
    const file = path.join(dir, 'avatar.png')
    writeFileSync(file, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))

    const { store, manager } = await makeManager()
    await manager.handleSettingsUpdate({ globalAvatar: setting(SETTING_TYPES.FILE, file, 'globalAvatar') } as unknown as AppSettings)
    const copied = store.getGlobalAvatar()
    expect(copied).toMatch(/^data:image\/png;base64,/)

    rmSync(dir, { recursive: true, force: true })
    expect(existsSync(file)).toBe(false)

    // A fresh manager re-reads the setting on startup; the file is gone but the copy stays.
    const manager2 = new SettingsManager(store, { onProfilesChanged: vi.fn(), onGlobalsChanged: vi.fn() })
    await manager2.handleSettingsUpdate({ globalAvatar: setting(SETTING_TYPES.FILE, file, 'globalAvatar') } as unknown as AppSettings)
    expect(store.getGlobalAvatar()).toBe(copied)
  })

  it('clears the default profile when its account is removed', async () => {
    const { manager } = await makeManager()
    await manager.handleSettingsUpdate({
      defaultProfile: { ...setting(SETTING_TYPES.SELECT, 'p1', 'defaultProfile'), options: [] },
    } as unknown as AppSettings)
    await manager.clearDefaultProfile('p1')
    expect(mockState.setSettingsCalls.some((call) => call.defaultProfile?.value === '')).toBe(true)
  })

  it('deletes the selected account from the manage-accounts block', async () => {
    const { store, manager, onProfilesChanged } = await makeManager()
    const profile = await store.upsertProfile({
      label: 'Old account',
      provider: 'github',
      serverUrl: 'https://github.com',
      primaryColor: '#111111',
      secondaryColor: '#ffffff',
    })
    await store.setToken(profile.id, 'secret')

    await manager.handleSettingsUpdate({
      manageAccount: setting(SETTING_TYPES.SELECT, profile.id, 'manageAccount'),
      manageDelete: setting(SETTING_TYPES.BOOLEAN, true, 'manageDelete'),
    } as unknown as AppSettings)

    expect(store.getProfiles()).toHaveLength(0)
    await expect(store.getToken(profile.id)).resolves.toBeUndefined()
    expect(onProfilesChanged).toHaveBeenCalled()
  })

  it('saves the token without wiping it from settings', async () => {
    const { store, manager } = await makeManager()
    const profile = await store.upsertProfile({
      label: 'Token account',
      provider: 'github',
      serverUrl: 'https://github.com',
      primaryColor: '#222222',
      secondaryColor: '#ffffff',
    })
    const tokenId = profileSettingId(profile.id, 'token')
    mockState.setSettingsCalls = []

    await manager.handleSettingsUpdate({
      [tokenId]: setting(SETTING_TYPES.STRING, 'secret-token', tokenId),
    } as unknown as AppSettings)

    await expect(store.getToken(profile.id)).resolves.toBe('secret-token')
    const blanked = mockState.setSettingsCalls.some((call) => call[tokenId]?.value === '')
    expect(blanked).toBe(false)
  })

  it('rebuilds settings in section order when the stored order differs', async () => {
    const { store, manager } = await makeManager()
    await store.upsertProfile({
      label: 'Ordered',
      provider: 'github',
      serverUrl: 'https://github.com',
      primaryColor: '#123456',
      secondaryColor: '#ffffff',
    })
    mockState.settings = {
      refreshInterval: setting(SETTING_TYPES.NUMBER, 5, 'refreshInterval'),
      legacyThing: setting(SETTING_TYPES.STRING, 'old', 'legacyThing'),
    }
    mockState.setSettingsCalls = []
    mockState.saveSettingsCalls = []

    await manager.syncProfileSettings(store.getProfiles())

    const last = mockState.saveSettingsCalls.at(-1) as Record<string, unknown>
    const keys = Object.keys(last)
    expect(keys[0]).toBe('section_manage')
    expect(keys.indexOf('section_add')).toBeLessThan(keys.indexOf('section_app'))
    expect(keys.indexOf('section_app')).toBeLessThan(keys.indexOf('section_profiles'))
    expect(keys.some((key) => key.endsWith('_section'))).toBe(true)
    expect(keys).not.toContain('legacyThing')
  })

  it('warns about duplicate primary colors and picks unused defaults', async () => {
    const { store, manager } = await makeManager()
    await store.upsertProfile({
      label: 'A',
      provider: 'github',
      serverUrl: 'https://github.com',
      primaryColor: '#111111',
      secondaryColor: '#ffffff',
    })
    await store.upsertProfile({
      label: 'B',
      provider: 'forgejo',
      serverUrl: 'http://localhost:3000',
      primaryColor: '#111111',
      secondaryColor: '#ffffff',
    })

    mockState.setSettingsCalls = []
    mockState.saveSettingsCalls = []
    await manager.syncProfileSettings(store.getProfiles())
    const merged = Object.assign({}, ...mockState.saveSettingsCalls) as Record<string, any>
    const hints = Object.values(merged).filter((entry) => String(entry?.description ?? '').includes('Also used by'))
    expect(hints.length).toBeGreaterThan(0)
    expect(store.nextPrimaryColor()).not.toBe('#111111')
  })
})
