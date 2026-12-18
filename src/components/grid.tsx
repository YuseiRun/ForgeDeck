import React from 'react'
import { PROVIDER_META } from '../../shared/meta'
import { appActions, avatarFor, useAppState } from '../stores/appStore'
import { withAlpha, plural } from '../utils/format'
import { ErrorBanner } from './shell'
import { Avatar, EmptyState, Icon, ProviderBadge } from './ui'

export const ProfileGrid = (): React.ReactElement => {
  const state = useAppState()
  const profiles = state.profiles
  const preferences = state.preferences

  const counts = (profileId?: string) => ({
    repos: state.repos.filter((repo) => !profileId || repo.profileId === profileId).length,
    issues: state.issues.filter((issue) => !profileId || issue.profileId === profileId).length,
    pulls: state.pulls.filter((pull) => !profileId || pull.profileId === profileId).length,
    unread: state.notifications.filter((notification) => notification.unread && (!profileId || notification.profileId === profileId)).length,
  })

  const allCounts = counts()
  const dots = profiles.slice(0, 8)

  return (
    <div className="p-2">
      <ErrorBanner />

      <button
        onClick={() => appActions.openProfile('all', 'All Profiles')}
        className="mb-2 flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left active:opacity-90"
        style={{
          backgroundColor: preferences.allPrimaryColor,
          color: preferences.allSecondaryColor,
          borderColor: withAlpha(preferences.allSecondaryColor, 0.2),
        }}
      >
        {preferences.globalAvatar ? (
          <img
            src={preferences.globalAvatar}
            alt=""
            className="h-14 w-14 shrink-0 rounded-full object-cover"
            style={{ border: `2px solid ${withAlpha(preferences.allSecondaryColor, 0.3)}` }}
          />
        ) : (
          <span
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-white"
            style={{
              background:
                dots.length > 0
                  ? `conic-gradient(${dots.map((profile, index) => `${profile.primaryColor} ${(index * 360) / dots.length}deg ${((index + 1) * 360) / dots.length}deg`).join(', ')})`
                  : '#1e293b',
            }}
          >
            <span
              className="flex h-10 w-10 items-center justify-center rounded-full"
              style={{ backgroundColor: preferences.allPrimaryColor }}
            >
              <Icon name="grid" size={20} />
            </span>
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-[20px] font-bold">All Profiles</p>
          <p className="truncate text-[14px] opacity-80">
            {plural(profiles.length, 'account')} · {allCounts.repos} repos · {allCounts.issues} issues · {plural(allCounts.pulls, 'PR')}
          </p>
        </div>
        {allCounts.unread > 0 && (
          <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[11px] font-bold text-white">{allCounts.unread}</span>
        )}
        <Icon name="chevron" size={20} className="opacity-60" />
      </button>

      {profiles.length === 0 ? (
        <EmptyState
          icon="server"
          title="No accounts yet"
          hint="Add a GitHub, Codeberg or Forgejo account to see your repositories, issues, pull requests and pipelines."
        />
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {profiles.map((profile) => {
            const info = state.profileInfos[profile.id]
            const avatar = avatarFor(profile, info)
            const profileCounts = counts(profile.id)
            return (
              <button
                key={profile.id}
                onClick={() => appActions.openProfile(profile.id, profile.label)}
                className="flex h-[136px] flex-col justify-between rounded-2xl border p-3.5 text-left active:opacity-90"
                style={{
                  backgroundColor: profile.primaryColor,
                  color: profile.secondaryColor,
                  borderColor: withAlpha(profile.secondaryColor, 0.2),
                }}
              >
                <div className="flex items-center gap-2.5">
                  <Avatar
                    url={avatar}
                    label={profile.username ?? profile.label}
                    size={52}
                    background={withAlpha(profile.secondaryColor, 0.18)}
                    color={profile.secondaryColor}
                    ringPrimary={profile.primaryColor}
                    ringSecondary={profile.secondaryColor}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-[19px] font-bold leading-tight">{profile.label}</p>
                    <p className="truncate text-[13px] opacity-80">
                      {profile.username ? `@${profile.username}` : PROVIDER_META[profile.provider].label}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between text-[13px] opacity-85">
                  <span className="flex items-center gap-1.5 truncate">
                    {preferences.defaultProfileId === profile.id && (
                      <span className="rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase" style={{ backgroundColor: withAlpha(profile.secondaryColor, 0.2) }}>
                        default
                      </span>
                    )}
                    {profileCounts.repos} repos · {profileCounts.issues + profileCounts.pulls} open
                  </span>
                  <ProviderBadge provider={profile.provider} color={profile.secondaryColor} size={22} />
                </div>
              </button>
            )
          })}
        </div>
      )}

      <p className="mt-3 px-1 text-center text-[13px] leading-relaxed text-slate-500">
        Tap an account for repos, issues, pull requests and pipeline status. Tap a repo to narrow it down.
      </p>
    </div>
  )
}
