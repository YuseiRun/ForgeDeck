import { describe, expect, it, vi } from 'vitest'
import type { DataBundle, ForgeProfile } from '../../../shared/types'

const requestMock = vi.hoisted(() => vi.fn())
const onUpdateMock = vi.hoisted(() => vi.fn(() => () => undefined))

vi.mock('../../lib/deskthing', () => ({
  request: requestMock,
  onUpdate: onUpdateMock,
}))

import { appActions, getAppState } from '../appStore'

const profile: ForgeProfile = {
  id: 'p1',
  label: 'Mock Forgejo',
  provider: 'forgejo',
  serverUrl: 'http://localhost:3999',
  primaryColor: '#c2410c',
  secondaryColor: '#ffffff',
  enabled: true,
  insecureTls: false,
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2024-01-01T00:00:00.000Z',
}

const emptyBundle: DataBundle<never> = { items: [], errors: [] }

const bootstrap = {
  profiles: [profile],
  activeProfileId: 'all',
  context: null,
  secretInfo: { mode: 'file' as const, keyringAvailable: false },
  preferences: {
    defaultProfileId: 'p1',
    openNotificationInBrowser: true,
    allPrimaryColor: '#334155',
    allSecondaryColor: '#ffffff',
  },
}

describe('appStore navigation', () => {
  it('opens the default profile on start, and back/forward behave like history', async () => {
    requestMock.mockImplementation(async (_type: string, name: string) => {
      if (name === 'profiles') return bootstrap
      if (name === 'profile') return { profileId: 'p1', login: 'mockuser', webUrl: 'http://localhost:3999' }
      if (name === 'pipelines') return emptyBundle
      return emptyBundle
    })

    await appActions.init()
    let state = getAppState()
    expect(state.preferences.defaultProfileId).toBe('p1')
    expect(state.stacks.home.entries).toHaveLength(1)
    expect(state.stacks.home.entries[0]).toMatchObject({ kind: 'profile', profileId: 'p1' })

    appActions.back()
    state = getAppState()
    expect(state.stacks.home.entries).toHaveLength(0)
    expect(state.stacks.home.forward).toHaveLength(1)

    appActions.forward()
    state = getAppState()
    expect(state.stacks.home.entries).toHaveLength(1)
    expect(state.stacks.home.forward).toHaveLength(0)

    // Navigating somewhere new drops the forward history.
    appActions.back()
    appActions.openProfile('p1', 'Mock Forgejo')
    state = getAppState()
    expect(state.stacks.home.forward).toHaveLength(0)

    // "Switch profile" from the avatar menu returns to the grid.
    appActions.switchToGrid()
    expect(getAppState().stacks.home.entries).toHaveLength(0)
    expect(getAppState().tab).toBe('home')
  })
})
