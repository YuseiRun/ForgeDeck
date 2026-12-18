export { PROVIDER_META, COLOR_PALETTE, TEXT_COLOR_PALETTE } from '../shared/meta'

export const APP_ID = 'forgedeck'
export const KEYRING_SERVICE = 'ForgeDeck'

export const SETTING_IDS = {
  refreshInterval: 'refreshInterval',
  secretStorage: 'secretStorage',
  projectDetection: 'projectDetection',
  projectRoot: 'projectRoot',
  insecureTlsDefault: 'insecureTlsDefault',
  defaultProfile: 'defaultProfile',
  globalAvatar: 'globalAvatar',
  openNotificationInBrowser: 'openNotificationInBrowser',
  allProfilesPrimaryColor: 'allProfilesPrimaryColor',
  allProfilesSecondaryColor: 'allProfilesSecondaryColor',
  uiZoom: 'uiZoom',
  hideTabLabels: 'hideTabLabels',
  paused: 'paused',
  // "Add account" slot: fill these in deskthing.app to create a profile there.
  addProvider: 'newAccountProvider',
  addLabel: 'newAccountLabel',
  addServerUrl: 'newAccountServerUrl',
  addToken: 'newAccountToken',
  addPrimaryColor: 'newAccountPrimaryColor',
  addSecondaryColor: 'newAccountSecondaryColor',
  addConfirm: 'newAccountConfirm',
  manageAccount: 'manageAccount',
  manageDelete: 'manageDelete',
} as const

export const ADD_ACCOUNT_SETTING_IDS = [
  SETTING_IDS.addProvider,
  SETTING_IDS.addLabel,
  SETTING_IDS.addServerUrl,
  SETTING_IDS.addToken,
  SETTING_IDS.addPrimaryColor,
  SETTING_IDS.addSecondaryColor,
] as const

export const profileSettingId = (profileId: string, field: string) => `profile_${profileId}_${field}`

export const PROFILE_SETTING_FIELDS = [
  'label',
  'serverUrl',
  'apiUrl',
  'token',
  'primaryColor',
  'secondaryColor',
  'enabled',
  'insecureTls',
  'delete',
] as const
export type ProfileSettingField = (typeof PROFILE_SETTING_FIELDS)[number]
