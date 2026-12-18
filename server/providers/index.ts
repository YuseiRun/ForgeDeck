import type { ForgeProfile } from '../../shared/types'
import { ForgejoAdapter } from './forgejo'
import { GithubAdapter } from './github'
import { GitlabAdapter } from './gitlab'
import type { ForgeAdapter } from './types'

export const createAdapter = (profile: ForgeProfile, token?: string): ForgeAdapter => {
  switch (profile.provider) {
    case 'github':
      return new GithubAdapter({ profile, token })
    case 'gitlab':
      return new GitlabAdapter({ profile, token })
    default:
      return new ForgejoAdapter({ profile, token })
  }
}

export type { ForgeAdapter }
