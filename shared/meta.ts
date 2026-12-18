import type { ProviderKind } from './types'

export const PROVIDER_META: Record<
  ProviderKind,
  {
    label: string
    shortLabel: string
    defaultServerUrl: string
    defaultApiUrl?: string
    primaryColor: string
  }
> = {
  github: {
    label: 'GitHub',
    shortLabel: 'GH',
    defaultServerUrl: 'https://github.com',
    defaultApiUrl: 'https://api.github.com',
    primaryColor: '#6e40c9',
  },
  codeberg: {
    label: 'Codeberg',
    shortLabel: 'CB',
    defaultServerUrl: 'https://codeberg.org',
    primaryColor: '#1d4ed8',
  },
  forgejo: {
    label: 'Forgejo',
    shortLabel: 'FJ',
    defaultServerUrl: 'http://localhost:3000',
    primaryColor: '#c2410c',
  },
  gitlab: {
    label: 'GitLab',
    shortLabel: 'GL',
    defaultServerUrl: 'https://gitlab.com',
    primaryColor: '#e24329',
  },
}

/** Short source codes used in settings separators. */
export const PROVIDER_ABBR: Record<ProviderKind, string> = {
  github: 'GH',
  codeberg: 'CB',
  forgejo: 'F',
  gitlab: 'GL',
}

/** Palette offered in the color pickers (all readable on the dark UI). */
export const COLOR_PALETTE = [
  '#6e40c9',
  '#1d4ed8',
  '#c2410c',
  '#e24329',
  '#15803d',
  '#b91c1c',
  '#a16207',
  '#be185d',
  '#0f766e',
  '#7e22ce',
  '#be123c',
  '#4d7c0f',
  '#0e7490',
  '#334155',
  '#1f2937',
]

/** Secondary (text) palette suggestions. */
export const TEXT_COLOR_PALETTE = ['#ffffff', '#e2e8f0', '#fef3c7', '#dcfce7', '#dbeafe', '#0b0d10']
