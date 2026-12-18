import { DeskThing } from '@deskthing/server'
import { SETTING_TYPES } from '@deskthing/types'
import type { AppSettings, SettingsType } from '@deskthing/types'
import { existsSync, readFileSync, statSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { PROVIDER_META, PROVIDER_ABBR } from '../shared/meta'
import { PROVIDER_KINDS } from '../shared/types'
import type { AppPreferences, ForgeProfile, ProviderKind } from '../shared/types'
import { PROFILE_SETTING_FIELDS, SETTING_IDS, profileSettingId } from './constants'
import type { ProfileStore, SecretMode } from './store'
import { defaultSecondaryColor } from './store'

interface SettingsCallbacks {
  onProfilesChanged: () => void
  onGlobalsChanged: () => void
}

const SECTION_IDS = {
  manage: 'section_manage',
  add: 'section_add',
  app: 'section_app',
  profiles: 'section_profiles',
} as const

const PROFILE_FIELD_ORDER = [
  'label',
  'serverUrl',
  'apiUrl',
  'token',
  'primaryColor',
  'secondaryColor',
  'enabled',
  'insecureTls',
] as const

const fieldLabel = (field: string): string => {
  switch (field) {
    case 'label':
      return 'Display name'
    case 'serverUrl':
      return 'Server URL'
    case 'apiUrl':
      return 'API URL override'
    case 'token':
      return 'Access token'
    case 'primaryColor':
      return 'Primary color (background)'
    case 'secondaryColor':
      return 'Secondary color (text)'
    case 'enabled':
      return 'Enabled'
    case 'insecureTls':
      return 'Allow self-signed HTTPS'
    default:
      return field
  }
}

const dashes = (text: string): string => `- ${text} -`

export class SettingsManager {
  private globals: Record<string, unknown> = {}
  private callbacks: SettingsCallbacks
  private currentSettings: AppSettings = {}
  private addSlotPending = false
  private manageDeletePending = false
  private lastAvatarPath: string | undefined
  private lastSavedTokens: Record<string, string> = {}
  private settingsLoaded = false
  private reordering = false

  constructor(private store: ProfileStore, callbacks: SettingsCallbacks) {
    this.callbacks = callbacks
  }

  async init(): Promise<void> {
    await DeskThing.initSettings(this.buildOrderedSettings(this.store.getProfiles()))
    let settings = await DeskThing.getSettings()
    for (let attempt = 0; attempt < 3 && !settings; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 400))
      settings = await DeskThing.getSettings()
    }
    if (settings) await this.handleSettingsUpdate(settings)
  }

  /**
   * Settings can be unavailable right after install/restart. Writing a partial
   * object in that state would overwrite the settings on the server, so only
   * ever write after a successful read.
   */
  private async ensureSettingsLoaded(): Promise<boolean> {
    if (this.settingsLoaded) return true
    const settings = await DeskThing.getSettings()
    if (!settings) return false
    this.currentSettings = settings
    this.captureGlobals(settings)
    this.settingsLoaded = true
    return true
  }

  private captureGlobals(settings: AppSettings): void {
    for (const id of [
      SETTING_IDS.refreshInterval,
      SETTING_IDS.secretStorage,
      SETTING_IDS.projectDetection,
      SETTING_IDS.projectRoot,
      SETTING_IDS.insecureTlsDefault,
      SETTING_IDS.defaultProfile,
      SETTING_IDS.globalAvatar,
      SETTING_IDS.openNotificationInBrowser,
      SETTING_IDS.allProfilesPrimaryColor,
      SETTING_IDS.allProfilesSecondaryColor,
      SETTING_IDS.uiZoom,
      SETTING_IDS.hideTabLabels,
      SETTING_IDS.paused,
    ]) {
      const setting = settings[id]
      if (setting) this.globals[id] = setting.value
    }
  }

  getRefreshInterval(): number {
    const value = Number(this.globals[SETTING_IDS.refreshInterval])
    return Number.isFinite(value) && value > 0 ? value : 5
  }

  getSecretMode(): SecretMode {
    return this.globals[SETTING_IDS.secretStorage] === 'keyring' ? 'keyring' : 'file'
  }

  isProjectDetectionEnabled(): boolean {
    const value = this.globals[SETTING_IDS.projectDetection]
    return value === undefined ? true : Boolean(value)
  }

  isPaused(): boolean {
    return Boolean(this.globals[SETTING_IDS.paused])
  }

  getProjectRoot(): string | undefined {
    const value = this.globals[SETTING_IDS.projectRoot]
    return typeof value === 'string' && value.trim() ? value.trim() : undefined
  }

  getInsecureTlsDefault(): boolean {
    return Boolean(this.globals[SETTING_IDS.insecureTlsDefault])
  }

  getDefaultProfileId(): string {
    const value = this.globals[SETTING_IDS.defaultProfile]
    return typeof value === 'string' ? value : ''
  }

  shouldOpenNotificationInBrowser(): boolean {
    const value = this.globals[SETTING_IDS.openNotificationInBrowser]
    return value === undefined ? true : Boolean(value)
  }

  getPreferences(): AppPreferences {
    return {
      defaultProfileId: this.getDefaultProfileId(),
      globalAvatar: this.store.getGlobalAvatar(),
      openNotificationInBrowser: this.shouldOpenNotificationInBrowser(),
      allPrimaryColor: String(this.globals[SETTING_IDS.allProfilesPrimaryColor] ?? '#334155'),
      allSecondaryColor: String(this.globals[SETTING_IDS.allProfilesSecondaryColor] ?? '#ffffff'),
      uiZoom: Number(this.globals[SETTING_IDS.uiZoom]) || 100,
      hideTabLabels:
        this.globals[SETTING_IDS.hideTabLabels] === undefined ? true : Boolean(this.globals[SETTING_IDS.hideTabLabels]),
      paused: this.isPaused(),
    }
  }

  /** Keeps the default-profile setting valid when an account is removed. */
  async clearDefaultProfile(profileId: string): Promise<void> {
    if (this.getDefaultProfileId() !== profileId) return
    const setting = this.currentSettings[SETTING_IDS.defaultProfile]
    if (!setting) return
    await DeskThing.setSettings({
      [SETTING_IDS.defaultProfile]: {
        id: SETTING_IDS.defaultProfile,
        label: 'Default profile on start',
        description: 'Open this profile when the app starts. Use the back button to reach the account grid.',
        type: SETTING_TYPES.SELECT,
        value: '',
        options: setting.type === SETTING_TYPES.SELECT ? setting.options : [{ label: 'None (show grid)', value: '' }],
      },
    })
  }

  /** Change the zoom from inside the app (mirrors the DeskThing range setting). */
  async setZoom(value: number): Promise<void> {
    if (!(await this.ensureSettingsLoaded())) return
    const zoom = Math.min(160, Math.max(75, Math.round(value)))
    this.globals[SETTING_IDS.uiZoom] = zoom
    await DeskThing.setSettings({
      [SETTING_IDS.uiZoom]: {
        id: SETTING_IDS.uiZoom,
        label: 'Zoom / font size (%)',
        description: 'Scales the whole interface. Everything stays scrollable when it gets big.',
        type: SETTING_TYPES.RANGE,
        value: zoom,
        min: 75,
        max: 160,
        step: 5,
      },
    })
  }

  /** Pause/resume background work from inside the app. */
  async setPaused(paused: boolean): Promise<void> {
    if (!(await this.ensureSettingsLoaded())) return
    this.globals[SETTING_IDS.paused] = paused
    await DeskThing.setSettings({
      [SETTING_IDS.paused]: {
        id: SETTING_IDS.paused,
        label: 'Pause background work',
        description: 'Stops automatic refresh and current-project detection. Manual refresh still works.',
        type: SETTING_TYPES.BOOLEAN,
        value: paused,
      },
    })
  }

  /**
   * Copies the chosen avatar file into app data as a data URL, so the picture
   * survives the original file being moved or deleted.
   */
  private async syncGlobalAvatar(value: unknown): Promise<void> {
    const filePath = typeof value === 'string' ? value.trim() : ''
    if (filePath === this.lastAvatarPath) return
    this.lastAvatarPath = filePath
    if (!filePath) {
      this.store.setGlobalAvatar(undefined)
      return
    }
    try {
      const resolved = filePath.startsWith('~') ? path.join(os.homedir(), filePath.slice(1)) : filePath
      if (!existsSync(resolved)) {
        console.warn('[ForgeDeck] avatar file not found, keeping the saved copy:', resolved)
        return
      }
      if (statSync(resolved).size > 1_500_000) {
        console.warn('[ForgeDeck] avatar file is larger than 1.5MB, ignoring:', resolved)
        return
      }
      const extension = path.extname(resolved).toLowerCase()
      const mime =
        extension === '.jpg' || extension === '.jpeg'
          ? 'image/jpeg'
          : extension === '.webp'
            ? 'image/webp'
            : extension === '.gif'
              ? 'image/gif'
              : extension === '.svg'
                ? 'image/svg+xml'
                : 'image/png'
      this.store.setGlobalAvatar(`data:${mime};base64,${readFileSync(resolved).toString('base64')}`)
    } catch (error) {
      console.warn('[ForgeDeck] could not read avatar file, keeping the saved copy:', error)
    }
  }

  private section(id: string, label: string, source?: string): SettingsType {
    return {
      id,
      label,
      type: SETTING_TYPES.STRING,
      value: '',
      disabled: true,
      ...(source ? { source } : {}),
    } as SettingsType
  }

  private nextUnusedPrimary(): string {
    return this.store.nextPrimaryColor()
  }

  private defaultAddSlot(): AppSettings {
    return {
      [SETTING_IDS.addProvider]: {
        id: SETTING_IDS.addProvider,
        label: 'New account: forge',
        description: 'GitHub, Codeberg, Forgejo/self-hosted or GitLab.',
        type: SETTING_TYPES.SELECT,
        value: 'github',
        options: PROVIDER_KINDS.map((kind) => ({ label: PROVIDER_META[kind].label, value: kind })),
      },
      [SETTING_IDS.addLabel]: {
        id: SETTING_IDS.addLabel,
        label: 'New account: display name',
        description: 'Shown on the account tile and switcher.',
        type: SETTING_TYPES.STRING,
        value: '',
      },
      [SETTING_IDS.addServerUrl]: {
        id: SETTING_IDS.addServerUrl,
        label: 'New account: server URL',
        description: 'Leave empty for the forge default. Plain http:// is fine for a local Forgejo, e.g. http://192.168.1.XX:3000',
        type: SETTING_TYPES.STRING,
        value: '',
      },
      [SETTING_IDS.addToken]: {
        id: SETTING_IDS.addToken,
        label: 'New account: access token',
        description: 'Saved with the account. Cleared from this field after the account is created.',
        type: SETTING_TYPES.STRING,
        value: '',
      },
      [SETTING_IDS.addPrimaryColor]: {
        id: SETTING_IDS.addPrimaryColor,
        label: 'New account: primary color (background)',
        description: 'Defaults to a color that no other account is using.',
        type: SETTING_TYPES.COLOR,
        value: this.nextUnusedPrimary(),
      },
      [SETTING_IDS.addSecondaryColor]: {
        id: SETTING_IDS.addSecondaryColor,
        label: 'New account: secondary color (text)',
        description: 'Text color for this account’s items.',
        type: SETTING_TYPES.COLOR,
        value: '#ffffff',
      },
      [SETTING_IDS.addConfirm]: {
        id: SETTING_IDS.addConfirm,
        label: 'Add account now',
        description: 'Turn on to create the account from the fields above. The fields reset afterwards.',
        type: SETTING_TYPES.BOOLEAN,
        value: false,
      },
    }
  }

  private defaultGlobals(profiles: ForgeProfile[]): AppSettings {
    return {
      [SETTING_IDS.refreshInterval]: {
        id: SETTING_IDS.refreshInterval,
        label: 'Refresh interval (minutes)',
        description: 'How long forge data stays cached before it is fetched again.',
        type: SETTING_TYPES.NUMBER,
        value: 5,
        min: 1,
        max: 120,
      },
      [SETTING_IDS.uiZoom]: {
        id: SETTING_IDS.uiZoom,
        label: 'Zoom / font size (%)',
        description: 'Scales the whole interface. Everything stays scrollable when it gets big.',
        type: SETTING_TYPES.RANGE,
        value: 100,
        min: 75,
        max: 160,
        step: 5,
      },
      [SETTING_IDS.hideTabLabels]: {
        id: SETTING_IDS.hideTabLabels,
        label: 'Hide labels under top bar tabs',
        description: 'Show only the icons for Home, Inbox, Accounts and Settings.',
        type: SETTING_TYPES.BOOLEAN,
        value: true,
      },
      [SETTING_IDS.paused]: {
        id: SETTING_IDS.paused,
        label: 'Pause background work',
        description: 'Stops automatic refresh and current-project detection. Manual refresh still works.',
        type: SETTING_TYPES.BOOLEAN,
        value: false,
      },
      [SETTING_IDS.secretStorage]: {
        id: SETTING_IDS.secretStorage,
        label: 'Token storage',
        description:
          'Where access tokens are kept. "OS keyring" uses the system secret service when available; otherwise tokens stay in the app data file.',
        type: SETTING_TYPES.SELECT,
        value: 'file',
        options: [
          { label: 'App data file', value: 'file' },
          { label: 'OS keyring', value: 'keyring' },
        ],
      },
      [SETTING_IDS.defaultProfile]: {
        id: SETTING_IDS.defaultProfile,
        label: 'Default profile on start',
        description: 'Open this profile when the app starts. Use the back button to reach the account grid.',
        type: SETTING_TYPES.SELECT,
        value: '',
        options: [
          { label: 'None (show grid)', value: '' },
          ...profiles.map((profile) => ({ label: profile.label, value: profile.id })),
        ],
      },
      [SETTING_IDS.globalAvatar]: {
        id: SETTING_IDS.globalAvatar,
        label: 'Profile picture (All Profiles only)',
        description:
          'Shown for the merged All Profiles view in the top bar. Individual accounts use their GitHub/GitLab/Forgejo profile picture. A copy is saved inside the app, so moving or deleting the original file is safe.',
        type: SETTING_TYPES.FILE,
        value: '',
        fileTypes: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'] }],
      },
      [SETTING_IDS.openNotificationInBrowser]: {
        id: SETTING_IDS.openNotificationInBrowser,
        label: 'Open notification in browser',
        description: 'When a notification is tapped, also open its page in the default browser on the DeskThing host.',
        type: SETTING_TYPES.BOOLEAN,
        value: true,
      },
      [SETTING_IDS.allProfilesPrimaryColor]: {
        id: SETTING_IDS.allProfilesPrimaryColor,
        label: 'All Profiles: primary color (background)',
        description: 'Used for the merged view and for the notification bubble when several accounts have notifications.',
        type: SETTING_TYPES.COLOR,
        value: '#334155',
      },
      [SETTING_IDS.allProfilesSecondaryColor]: {
        id: SETTING_IDS.allProfilesSecondaryColor,
        label: 'All Profiles: secondary color (text)',
        type: SETTING_TYPES.COLOR,
        value: '#ffffff',
      },
      [SETTING_IDS.projectDetection]: {
        id: SETTING_IDS.projectDetection,
        label: 'Detect current project',
        description: 'Look at open terminals and the working directory to highlight the project you are in.',
        type: SETTING_TYPES.BOOLEAN,
        value: true,
      },
      [SETTING_IDS.projectRoot]: {
        id: SETTING_IDS.projectRoot,
        label: 'Pinned project folder',
        description: 'Optional. Always show this project instead of auto-detecting.',
        type: SETTING_TYPES.FILE,
        value: '',
        fileTypes: [{ name: 'Folder', extensions: ['*'] }],
      },
      [SETTING_IDS.insecureTlsDefault]: {
        id: SETTING_IDS.insecureTlsDefault,
        label: 'Allow self-signed HTTPS by default',
        description: 'New accounts accept self-signed certificates unless changed per account.',
        type: SETTING_TYPES.BOOLEAN,
        value: false,
      },
    }
  }

  private duplicateHint(profileId: string | undefined, primaryColor: string): string | undefined {
    const owner = this.store.findPrimaryColorOwner(profileId, primaryColor)
    return owner ? `⚠ Also used by "${owner.label}" - colors should be unique per account.` : undefined
  }

  private profileSettings(profile: ForgeProfile): AppSettings {
    const base = { source: profile.id }
    const tokenId = profileSettingId(profile.id, 'token')
    const tokenSetting = this.currentSettings[tokenId]
    const tokenValue = tokenSetting && typeof tokenSetting.value === 'string' ? tokenSetting.value : ''
    return {
      [profileSettingId(profile.id, 'label')]: {
        ...base,
        id: profileSettingId(profile.id, 'label'),
        label: `${profile.label}: ${fieldLabel('label')}`,
        type: SETTING_TYPES.STRING,
        value: profile.label,
      },
      [profileSettingId(profile.id, 'serverUrl')]: {
        ...base,
        id: profileSettingId(profile.id, 'serverUrl'),
        label: `${profile.label}: ${fieldLabel('serverUrl')}`,
        type: SETTING_TYPES.STRING,
        value: profile.serverUrl,
      },
      [profileSettingId(profile.id, 'apiUrl')]: {
        ...base,
        id: profileSettingId(profile.id, 'apiUrl'),
        label: `${profile.label}: ${fieldLabel('apiUrl')}`,
        description: 'Leave empty unless your forge uses a non-standard API location.',
        type: SETTING_TYPES.STRING,
        value: profile.apiUrl ?? '',
      },
      [tokenId]: {
        ...base,
        id: tokenId,
        label: `${profile.label}: ${fieldLabel('token')}`,
        description: 'Paste a personal access token to add or replace it. The value is saved with the account.',
        type: SETTING_TYPES.STRING,
        value: tokenValue,
      },
      [profileSettingId(profile.id, 'primaryColor')]: {
        ...base,
        id: profileSettingId(profile.id, 'primaryColor'),
        label: `${profile.label}: ${fieldLabel('primaryColor')}`,
        description: this.duplicateHint(profile.id, profile.primaryColor) ?? 'Background color for this account’s items.',
        type: SETTING_TYPES.COLOR,
        value: profile.primaryColor,
      },
      [profileSettingId(profile.id, 'secondaryColor')]: {
        ...base,
        id: profileSettingId(profile.id, 'secondaryColor'),
        label: `${profile.label}: ${fieldLabel('secondaryColor')}`,
        description: 'Text color for this account’s items. Pick something readable on the primary color.',
        type: SETTING_TYPES.COLOR,
        value: profile.secondaryColor,
      },
      [profileSettingId(profile.id, 'enabled')]: {
        ...base,
        id: profileSettingId(profile.id, 'enabled'),
        label: `${profile.label}: ${fieldLabel('enabled')}`,
        type: SETTING_TYPES.BOOLEAN,
        value: profile.enabled,
      },
      [profileSettingId(profile.id, 'insecureTls')]: {
        ...base,
        id: profileSettingId(profile.id, 'insecureTls'),
        label: `${profile.label}: ${fieldLabel('insecureTls')}`,
        type: SETTING_TYPES.BOOLEAN,
        value: profile.insecureTls,
      },
    }
  }

  /**
   * The full settings object in display order. DeskThing renders settings in
   * stored key order, so this is rebuilt and saved whole.
   */
  private buildOrderedSettings(profiles: ForgeProfile[]): AppSettings {
    const addSlot = this.defaultAddSlot()
    const globals = this.defaultGlobals(profiles)
    const profileGroups = profiles.map((profile) => this.profileSettings(profile))

    const entries: Array<{ section: string; label: string; source?: string } | { id: string }> = [
      { section: SECTION_IDS.manage, label: dashes('Manage accounts') },
      { id: SETTING_IDS.manageAccount },
      { id: SETTING_IDS.manageDelete },
      { section: SECTION_IDS.add, label: dashes('Add account') },
      ...Object.keys(addSlot).map((id) => ({ id })),
      { section: SECTION_IDS.app, label: dashes('App settings') },
      ...Object.keys(globals).map((id) => ({ id })),
      { section: SECTION_IDS.profiles, label: dashes('Profiles') },
      ...profiles.flatMap((profile) => [
        {
          section: profileSettingId(profile.id, 'section'),
          label: dashes(`${profile.username ?? profile.label}:(${PROVIDER_ABBR[profile.provider]})`),
          source: profile.id,
        },
        ...PROFILE_FIELD_ORDER.map((field) => ({ id: profileSettingId(profile.id, field) })),
      ]),
    ]

    const pool: Record<string, SettingsType> = {
      ...(globals as unknown as Record<string, SettingsType>),
      ...(addSlot as unknown as Record<string, SettingsType>),
      ...Object.assign({}, ...profileGroups) as Record<string, SettingsType>,
    }

    const ordered: AppSettings = {}
    for (const entry of entries) {
      if ('section' in entry) {
        ordered[entry.section] = this.section(entry.section, entry.label, entry.source) as SettingsType & { id: string }
        continue
      }
      const existing = this.currentSettings[entry.id]
      const next = existing ?? pool[entry.id]
      if (next) ordered[entry.id] = { ...next, id: entry.id } as SettingsType & { id: string }
    }

    // Always refresh dynamic option lists.
    const manageOptions = [
      { label: '(no account)', value: '' },
      ...profiles.map((profile) => ({ label: `${profile.label} (${profile.serverUrl})`, value: profile.id })),
    ]
    const selected = String(this.currentSettings[SETTING_IDS.manageAccount]?.value ?? '')
    ordered[SETTING_IDS.manageAccount] = {
      ...(ordered[SETTING_IDS.manageAccount] as SettingsType),
      type: SETTING_TYPES.SELECT,
      value: profiles.some((profile) => profile.id === selected) ? selected : profiles[0]?.id ?? '',
      options: manageOptions,
    } as SettingsType & { id: string }
    ordered[SETTING_IDS.defaultProfile] = {
      ...(ordered[SETTING_IDS.defaultProfile] as SettingsType),
      type: SETTING_TYPES.SELECT,
      options: [{ label: 'None (show grid)', value: '' }, ...profiles.map((profile) => ({ label: profile.label, value: profile.id }))],
    } as SettingsType & { id: string }

    return ordered
  }

  async syncProfileSettings(profiles: ForgeProfile[]): Promise<void> {
    if (!(await this.ensureSettingsLoaded())) {
      console.warn('[ForgeDeck] settings not available yet; skipping settings sync')
      return
    }
    await this.persistOrderedSettings(this.buildOrderedSettings(profiles))
  }

  /**
   * DeskThing merges settings objects, which keeps old key order and appends
   * new keys at the end. To get sections in the right place we delete and
   * re-add the whole set when the order differs.
   */
  private async persistOrderedSettings(ordered: AppSettings): Promise<void> {
    const currentIds = Object.keys(this.currentSettings)
    const desiredIds = Object.keys(ordered)
    const sameOrder =
      currentIds.length === desiredIds.length && currentIds.every((id, index) => desiredIds[index] === id)
    if (sameOrder) {
      await DeskThing.setSettings(ordered)
      this.currentSettings = ordered
      return
    }

    this.reordering = true
    try {
      await DeskThing.deleteSettings([...new Set([...currentIds, ...desiredIds])])
      // deleteSettings is fire-and-forget; wait until the server reflects it,
      // otherwise the next save merges into the old (unwanted) order.
      let cleared = false
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const current = await DeskThing.getSettings()
        if (current && Object.keys(current).length === 0) {
          cleared = true
          break
        }
        await new Promise((resolve) => setTimeout(resolve, 300))
      }
      if (!cleared) {
        console.warn('[ForgeDeck] settings were not cleared in time; keeping values in the old order')
        await DeskThing.setSettings(ordered)
        return
      }
      DeskThing.saveSettings(ordered)
    } catch (error) {
      console.warn('[ForgeDeck] settings reorder failed, restoring values:', error)
      try {
        await DeskThing.setSettings(ordered)
      } catch (inner) {
        console.error('[ForgeDeck] could not restore settings:', inner)
      }
    } finally {
      this.currentSettings = ordered
      this.reordering = false
    }
  }

  async removeProfileSettings(profileId: string): Promise<void> {
    await DeskThing.deleteSettings(PROFILE_SETTING_FIELDS.map((field) => profileSettingId(profileId, field)))
  }

  /** Create an account from the "new account" settings slot, if requested. */
  private async handleAddAccountSlot(settings: AppSettings): Promise<boolean> {
    const confirm = settings[SETTING_IDS.addConfirm]?.value === true
    if (!confirm) {
      this.addSlotPending = false
      return false
    }
    if (this.addSlotPending) return false
    this.addSlotPending = true

    const provider = (settings[SETTING_IDS.addProvider]?.value as ProviderKind) ?? 'github'
    const primaryColor = String(settings[SETTING_IDS.addPrimaryColor]?.value ?? '')
    const secondaryColor = String(settings[SETTING_IDS.addSecondaryColor]?.value ?? '')
    await this.store.upsertProfile(
      {
        label: String(settings[SETTING_IDS.addLabel]?.value ?? ''),
        provider,
        serverUrl: String(settings[SETTING_IDS.addServerUrl]?.value ?? ''),
        primaryColor,
        secondaryColor: secondaryColor || defaultSecondaryColor(primaryColor || PROVIDER_META[provider].primaryColor),
      },
      String(settings[SETTING_IDS.addToken]?.value ?? ''),
    )
    await this.resetAddAccountSlot()
    return true
  }

  private async resetAddAccountSlot(): Promise<void> {
    await DeskThing.setSettings({
      [SETTING_IDS.addLabel]: {
        id: SETTING_IDS.addLabel,
        label: 'New account: display name',
        description: 'Shown on the account tile and switcher.',
        type: SETTING_TYPES.STRING,
        value: '',
      },
      [SETTING_IDS.addServerUrl]: {
        id: SETTING_IDS.addServerUrl,
        label: 'New account: server URL',
        description: 'Leave empty for the forge default. Plain http:// is fine for a local Forgejo.',
        type: SETTING_TYPES.STRING,
        value: '',
      },
      [SETTING_IDS.addToken]: {
        id: SETTING_IDS.addToken,
        label: 'New account: access token',
        description: 'Saved with the account. Cleared from this field after the account is created.',
        type: SETTING_TYPES.STRING,
        value: '',
      },
      [SETTING_IDS.addPrimaryColor]: {
        id: SETTING_IDS.addPrimaryColor,
        label: 'New account: primary color (background)',
        description: 'Defaults to a color that no other account is using.',
        type: SETTING_TYPES.COLOR,
        value: this.nextUnusedPrimary(),
      },
      [SETTING_IDS.addSecondaryColor]: {
        id: SETTING_IDS.addSecondaryColor,
        label: 'New account: secondary color (text)',
        description: 'Text color for this account’s items.',
        type: SETTING_TYPES.COLOR,
        value: '#ffffff',
      },
      [SETTING_IDS.addConfirm]: {
        id: SETTING_IDS.addConfirm,
        label: 'Add account now',
        description: 'Turn on to create the account from the fields above. The fields reset afterwards.',
        type: SETTING_TYPES.BOOLEAN,
        value: false,
      },
    })
  }

  /** Delete the account selected in the "Manage accounts" settings block. */
  private async handleManageSlot(settings: AppSettings): Promise<boolean> {
    const confirm = settings[SETTING_IDS.manageDelete]?.value === true
    if (!confirm) {
      this.manageDeletePending = false
      return false
    }
    if (this.manageDeletePending) return false
    this.manageDeletePending = true

    const profileId = String(settings[SETTING_IDS.manageAccount]?.value ?? '')
    if (profileId) {
      await this.store.removeProfile(profileId)
      try {
        await this.removeProfileSettings(profileId)
      } catch (error) {
        console.warn('[ForgeDeck] could not remove profile settings:', error)
      }
      try {
        await this.clearDefaultProfile(profileId)
      } catch (error) {
        console.warn('[ForgeDeck] could not clear default profile:', error)
      }
    }
    try {
      await this.resetManageSlot()
    } catch (error) {
      console.warn('[ForgeDeck] could not reset manage slot:', error)
    }
    return Boolean(profileId)
  }

  private async resetManageSlot(): Promise<void> {
    const profiles = this.store.getProfiles()
    await DeskThing.setSettings({
      [SETTING_IDS.manageDelete]: {
        id: SETTING_IDS.manageDelete,
        label: 'Manage accounts: delete selected account',
        description: 'Turn on to permanently delete the selected account, its token and its settings.',
        type: SETTING_TYPES.BOOLEAN,
        value: false,
      },
      [SETTING_IDS.manageAccount]: {
        id: SETTING_IDS.manageAccount,
        label: 'Manage accounts: account',
        description: 'Select an existing account to remove.',
        type: SETTING_TYPES.SELECT,
        value: profiles[0]?.id ?? '',
        options: [
          { label: '(no account)', value: '' },
          ...profiles.map((profile) => ({ label: `${profile.label} (${profile.serverUrl})`, value: profile.id })),
        ],
      },
    })
  }

  async handleSettingsUpdate(settings: AppSettings): Promise<void> {
    // Intermediate event while settings are being rebuilt in a new order.
    if (this.reordering) return
    this.currentSettings = settings
    this.settingsLoaded = true
    this.captureGlobals(settings)
    let profilesChanged = false

    await this.syncGlobalAvatar(settings[SETTING_IDS.globalAvatar]?.value)

    if (await this.handleAddAccountSlot(settings)) profilesChanged = true
    if (await this.handleManageSlot(settings)) profilesChanged = true

    for (const [id, setting] of Object.entries(settings)) {
      if (!id.startsWith('profile_')) continue
      const [, profileId, field] = id.split('_')
      if (!profileId || !field) continue
      const profile = this.store.getProfile(profileId)
      if (!profile) continue
      const value = setting.value

      if (field === 'token') {
        const token = typeof value === 'string' ? value.trim() : ''
        if (token && token !== this.lastSavedTokens[id]) {
          await this.store.setToken(profileId, token)
          this.lastSavedTokens[id] = token
        }
        continue
      }

      if (field === 'label' && typeof value === 'string' && value !== profile.label) {
        await this.store.patchProfile(profileId, { label: value })
        profilesChanged = true
      } else if (field === 'serverUrl' && typeof value === 'string' && value !== profile.serverUrl) {
        await this.store.patchProfile(profileId, { serverUrl: value })
        profilesChanged = true
      } else if (field === 'apiUrl' && typeof value === 'string' && (value || undefined) !== profile.apiUrl) {
        await this.store.patchProfile(profileId, { apiUrl: value || undefined })
        profilesChanged = true
      } else if (field === 'primaryColor' && typeof value === 'string' && value !== profile.primaryColor) {
        await this.store.patchProfile(profileId, { primaryColor: value })
        profilesChanged = true
      } else if (field === 'secondaryColor' && typeof value === 'string' && value !== profile.secondaryColor) {
        await this.store.patchProfile(profileId, { secondaryColor: value })
        profilesChanged = true
      } else if (field === 'enabled' && typeof value === 'boolean' && value !== profile.enabled) {
        await this.store.patchProfile(profileId, { enabled: value })
        profilesChanged = true
      } else if (field === 'insecureTls' && typeof value === 'boolean' && value !== profile.insecureTls) {
        await this.store.patchProfile(profileId, { insecureTls: value })
        profilesChanged = true
      }
    }

    const mode = this.getSecretMode()
    if (mode !== this.store.getSecretMode()) {
      await this.store.setSecretMode(mode)
    }

    if (profilesChanged) this.callbacks.onProfilesChanged()
    this.callbacks.onGlobalsChanged()
  }
}
