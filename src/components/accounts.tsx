import React, { useState } from 'react'
import type { ForgeProfile, ProfileDraft, ProviderKind } from '../../shared/types'
import { PROVIDER_KINDS } from '../../shared/types'
import { COLOR_PALETTE, PROVIDER_META, TEXT_COLOR_PALETTE } from '../../shared/meta'
import { appActions, profileFor, useAppState, type View } from '../stores/appStore'
import { contrastRatio, contrastText, withAlpha } from '../utils/format'
import { Avatar, Button, Field, Icon, IconButton, ProviderBadge, Toggle, inputClass } from './ui'

export const ColorPicker = ({
  value,
  onChange,
  palette = COLOR_PALETTE,
}: {
  value: string
  onChange: (color: string) => void
  palette?: string[]
}): React.ReactElement => (
  <div className="flex flex-wrap items-center gap-2">
    {palette.map((color) => (
      <button
        key={color}
        type="button"
        onClick={() => onChange(color)}
        aria-label={`Use color ${color}`}
        className={`h-9 w-9 rounded-full border-2 transition-transform active:scale-90 ${
          value.toLowerCase() === color.toLowerCase() ? 'border-white' : 'border-transparent'
        }`}
        style={{ backgroundColor: color }}
      />
    ))}
    <label className="relative h-9 w-12 cursor-pointer overflow-hidden rounded-lg border border-[#2a3543]">
      <input
        type="color"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="absolute -inset-2 h-[200%] w-[200%] cursor-pointer border-0 bg-transparent p-0"
      />
    </label>
  </div>
)

const primaryCounts = (profiles: { primaryColor: string }[]): Map<string, number> => {
  const counts = new Map<string, number>()
  profiles.forEach((profile) => {
    const key = profile.primaryColor.toLowerCase()
    counts.set(key, (counts.get(key) ?? 0) + 1)
  })
  return counts
}

const ConfirmDelete = ({
  profile,
  onCancel,
  onConfirm,
}: {
  profile: ForgeProfile
  onCancel: () => void
  onConfirm: () => void
}): React.ReactElement => (
  <div className="fixed inset-0 z-50 flex flex-col bg-[#0b0f14] px-4 pb-8 pt-2">
    <div className="flex h-12 shrink-0 items-center gap-2">
      <IconButton icon="back" label="Close" onClick={onCancel} />
      <span className="text-[18px] font-semibold text-slate-100">Delete account</span>
    </div>
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-y-auto px-4 py-4 text-center">
      <span
        className="flex h-20 w-20 items-center justify-center rounded-full"
        style={{ backgroundColor: withAlpha(profile.primaryColor, 0.2), color: profile.primaryColor }}
      >
        <Icon name="trash" size={36} />
      </span>
      <p className="max-w-[560px] text-[26px] font-bold leading-tight text-slate-100">
        Do you want to delete “{profile.label}”?
      </p>
      <p className="text-[16px] font-medium text-slate-400">{profile.serverUrl}</p>
      <p className="max-w-[520px] text-[14px] leading-snug text-slate-500">
        The account, its stored token and its settings will be removed. This cannot be undone.
      </p>
    </div>
    <div className="flex shrink-0 gap-2">
      <Button variant="secondary" className="min-h-[56px] flex-1 text-[16px]" onClick={onCancel}>
        Cancel
      </Button>
      <Button variant="danger" className="min-h-[56px] flex-1 text-[16px]" onClick={onConfirm}>
        <Icon name="trash" size={18} /> Delete
      </Button>
    </div>
  </div>
)

export const AccountManager = (): React.ReactElement => {
  const state = useAppState()
  const counts = primaryCounts(state.profiles)
  const [pendingDelete, setPendingDelete] = useState<ForgeProfile | null>(null)

  return (
    <div className="space-y-2 p-2">
      <p className="rounded-xl border border-[#1a222c] bg-[#0e1319] p-3 text-[13px] leading-relaxed text-slate-500">
        Tokens can be pasted here, or per account in the DeskThing app settings on your computer (including a “New account”
        section). Primary color is the background of this account’s items, secondary is the text.
      </p>

      {state.profiles.map((profile, index) => {
        const info = state.profileInfos[profile.id]
        const duplicate = (counts.get(profile.primaryColor.toLowerCase()) ?? 0) > 1
        return (
          <div
            key={profile.id}
            className="flex items-center gap-2.5 rounded-xl border border-[#1a222c] bg-[#0e1319] p-2.5 pr-5"
            style={{ borderLeft: `4px solid ${profile.primaryColor}` }}
          >
            <Avatar
              url={info?.avatarUrl ?? profile.avatarUrl}
              label={profile.username ?? profile.label}
              size={48}
              background={profile.primaryColor}
              color={profile.secondaryColor}
            />
            <button className="min-w-0 flex-1 text-left" onClick={() => appActions.editAccount(profile.id)}>
              <p className="truncate text-[17px] font-semibold text-slate-100">
                {profile.label}{' '}
                {!profile.enabled && <span className="text-[12px] font-normal text-slate-500">(disabled)</span>}
              </p>
              <p className="truncate text-[13px] text-slate-500">
                {profile.username ? `@${profile.username} · ` : ''}
                {profile.serverUrl}
              </p>
              {duplicate && (
                <p className="flex items-center gap-1 text-[12px] font-medium text-amber-400">
                  <Icon name="x" size={11} /> Primary color is used by another account
                </p>
              )}
              {!profile.hasToken && (
                <p className="flex items-center gap-1 text-[12px] font-medium text-amber-400">
                  <Icon name="key" size={11} /> No token saved - add one to load this account
                </p>
              )}
            </button>
            <div className="flex shrink-0 items-center gap-1">
              <IconButton
                icon="chevron"
                label="Move up"
                disabled={index === 0}
                className="-rotate-90"
                onClick={() => void appActions.moveAccount(profile.id, -1)}
              />
              <IconButton
                icon="chevron"
                label="Move down"
                disabled={index === state.profiles.length - 1}
                className="rotate-90"
                onClick={() => void appActions.moveAccount(profile.id, 1)}
              />
              <IconButton icon="gear" label="Edit" onClick={() => appActions.editAccount(profile.id)} />
            </div>
            <div className="mx-1 h-8 w-px shrink-0 bg-[#243040]" />
            <div className="flex shrink-0 items-center">
              <IconButton
                icon="trash"
                label="Delete"
                className="text-rose-300"
                onClick={() => setPendingDelete(profile)}
              />
              {/* Keep the trash away from the physical right edge of the Car Thing. */}
              <div className="h-10 w-12 shrink-0" aria-hidden="true" />
            </div>
          </div>
        )
      })}

      {state.profiles.length === 0 && <p className="px-1 py-3 text-center text-[13px] text-slate-500">No accounts yet.</p>}

      <Button variant="primary" className="w-full" onClick={() => appActions.editAccount()}>
        <Icon name="plus" size={16} /> Add account
      </Button>

      {pendingDelete && (
        <ConfirmDelete
          profile={pendingDelete}
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => {
            const id = pendingDelete.id
            setPendingDelete(null)
            void appActions.deleteAccount(id)
          }}
        />
      )}

      <div className="rounded-xl border border-[#1a222c] bg-[#0e1319] p-3 text-[13px] leading-relaxed text-slate-500">
        Token storage:{' '}
        <span className="font-semibold text-slate-300">{state.secretMode === 'keyring' ? 'OS keyring' : 'app data file'}</span>
        {state.secretMode === 'keyring' && !state.keyringAvailable && ' (keyring unavailable on this device, using file)'}
        <br />
        Stored tokens are never sent back to the UI.
      </div>
    </div>
  )
}

const unusedPrimary = (profiles: Array<{ primaryColor: string }>): string => {
  const used = new Set(profiles.map((profile) => profile.primaryColor.toLowerCase()))
  return COLOR_PALETTE.find((color) => !used.has(color.toLowerCase())) ?? COLOR_PALETTE[profiles.length % COLOR_PALETTE.length]
}

export const AccountEditor = ({ view }: { view: Extract<View, { kind: 'editor' }> }): React.ReactElement => {
  const state = useAppState()
  const existing = view.profileId ? profileFor(state.profiles, view.profileId) : undefined

  const initialPrimary = existing?.primaryColor ?? unusedPrimary(state.profiles)
  const [provider, setProvider] = useState<ProviderKind>(existing?.provider ?? 'github')
  const [label, setLabel] = useState(existing?.label ?? '')
  const [serverUrl, setServerUrl] = useState(existing?.serverUrl ?? PROVIDER_META.github.defaultServerUrl)
  const [apiUrl, setApiUrl] = useState(existing?.apiUrl ?? '')
  const [token, setToken] = useState('')
  const [primaryColor, setPrimaryColor] = useState(initialPrimary)
  const [secondaryColor, setSecondaryColor] = useState(existing?.secondaryColor ?? contrastText(initialPrimary))
  const [secondaryTouched, setSecondaryTouched] = useState(Boolean(existing))
  const [enabled, setEnabled] = useState(existing?.enabled ?? true)
  const [insecureTls, setInsecureTls] = useState(existing?.insecureTls ?? false)
  const [sshKeyPath, setSshKeyPath] = useState(existing?.sshKeyPath ?? '')
  const [advanced, setAdvanced] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [saving, setSaving] = useState(false)

  const duplicate = state.profiles.find(
    (profile) => profile.id !== existing?.id && profile.primaryColor.toLowerCase() === primaryColor.toLowerCase(),
  )
  const contrast = contrastRatio(primaryColor, secondaryColor)

  const pickPrimary = (color: string): void => {
    setPrimaryColor(color)
    if (!secondaryTouched) setSecondaryColor(contrastText(color))
  }

  const pickSecondary = (color: string): void => {
    setSecondaryColor(color)
    setSecondaryTouched(true)
  }

  const selectProvider = (next: ProviderKind): void => {
    setProvider(next)
    if (!existing) {
      setServerUrl(PROVIDER_META[next].defaultServerUrl)
      const primary = unusedPrimary(state.profiles)
      setPrimaryColor(primary)
      if (!secondaryTouched) setSecondaryColor(contrastText(primary))
    }
  }

  const draft = (): ProfileDraft => ({
    id: existing?.id,
    label: label.trim() || PROVIDER_META[provider].label,
    provider,
    serverUrl: serverUrl.trim() || PROVIDER_META[provider].defaultServerUrl,
    apiUrl: apiUrl.trim() || undefined,
    primaryColor,
    secondaryColor,
    enabled,
    insecureTls,
    sshKeyPath: sshKeyPath.trim() || undefined,
    token: token.trim() || undefined,
  })

  const test = async (): Promise<void> => {
    setTesting(true)
    setTestResult(null)
    const result = await appActions.testAccount(draft(), existing?.id)
    setTesting(false)
    setTestResult(
      result.ok
        ? { ok: true, message: `Connected as ${result.login}${result.name ? ` (${result.name})` : ''}` }
        : { ok: false, message: result.error ?? 'Connection failed' },
    )
  }

  const save = async (): Promise<void> => {
    setSaving(true)
    await appActions.saveAccount(draft())
    setSaving(false)
  }

  return (
    <div className="space-y-2.5 p-2 pb-4">
      <Field label="Forge">
        <div className="grid grid-cols-2 gap-1.5">
          {PROVIDER_KINDS.map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => selectProvider(kind)}
              className={`flex min-h-[48px] items-center justify-center gap-2 rounded-lg border text-[15px] font-semibold ${
                provider === kind ? 'border-sky-500 bg-sky-500/15 text-slate-100' : 'border-[#243040] bg-[#0f141a] text-slate-400'
              }`}
            >
              <ProviderBadge provider={kind} color={PROVIDER_META[kind].primaryColor} size={18} />
              {PROVIDER_META[kind].label}
            </button>
          ))}
        </div>
      </Field>

      <Field label="Display name">
        <input
          className={inputClass}
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          placeholder={`e.g. ${PROVIDER_META[provider].label} work`}
        />
      </Field>

      <Field
        label="Server URL"
        hint={
          provider === 'github'
            ? 'github.com, or your GitHub Enterprise URL.'
            : provider === 'gitlab'
              ? 'gitlab.com, or your self-hosted GitLab URL.'
              : 'Your instance origin. Plain http:// is fine for local Forgejo, e.g. http://192.168.1.XX:3000'
        }
      >
        <input
          className={inputClass}
          value={serverUrl}
          onChange={(event) => setServerUrl(event.target.value)}
          placeholder={PROVIDER_META[provider].defaultServerUrl}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
      </Field>

      <Field
        label="Access token"
        hint={
          existing
            ? existing.hasToken
              ? 'Leave empty to keep the stored token.'
              : 'No token stored yet - paste one to load this account.'
            : 'Needs repo, issues, notifications and actions read access.'
        }
      >
        <input
          className={inputClass}
          type="password"
          value={token}
          onChange={(event) => setToken(event.target.value)}
          placeholder={existing?.hasToken ? 'Stored - enter a new token to replace' : 'Paste a personal access token'}
          autoComplete="off"
        />
      </Field>

      <Field label="Primary color · background">
        <ColorPicker value={primaryColor} onChange={pickPrimary} />
      </Field>
      <Field label="Secondary color · text">
        <ColorPicker value={secondaryColor} onChange={pickSecondary} palette={TEXT_COLOR_PALETTE} />
      </Field>

      <div
        className="rounded-xl border p-3"
        style={{
          backgroundColor: primaryColor,
          color: secondaryColor,
          borderColor: withAlpha(secondaryColor, 0.2),
        }}
      >
        <p className="text-[17px] font-bold">Preview · owl/observatory</p>
        <p className="text-[13px] opacity-80">Telescope drifts at night · #1 · 2 issues · main</p>
        <p className="mt-1 text-[12px] font-semibold uppercase opacity-80">CI in progress · 3 open PRs</p>
      </div>

      {duplicate && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-[13px] text-amber-200">
          ⚠ This primary color is already used by “{duplicate.label}”. Consider a different one so the accounts stay
          distinguishable.
        </p>
      )}
      {contrast < 3 && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-[13px] text-amber-200">
          ⚠ Text and background have low contrast ({contrast.toFixed(1)}:1). Text may be hard to read.
        </p>
      )}

      <button
        type="button"
        onClick={() => setAdvanced((value) => !value)}
        className="flex items-center gap-1 text-[13px] font-semibold text-sky-400"
      >
        <Icon name="chevron" size={14} className={advanced ? 'rotate-90' : ''} /> Advanced
      </button>

      {advanced && (
        <div className="space-y-2.5 rounded-xl border border-[#1a222c] p-2.5">
          <Field label="API URL override" hint="Only for reverse proxies or GitHub Enterprise (…/api/v3).">
            <input
              className={inputClass}
              value={apiUrl}
              onChange={(event) => setApiUrl(event.target.value)}
              placeholder={
                provider === 'gitlab'
                  ? `${PROVIDER_META[provider].defaultServerUrl}/api/v4`
                  : PROVIDER_META[provider].defaultApiUrl ?? `${PROVIDER_META[provider].defaultServerUrl}/api/v1`
              }
            />
          </Field>
          <Field label="SSH key path" hint="Optional. Used for SSH clone URLs and future git actions.">
            <input
              className={inputClass}
              value={sshKeyPath}
              onChange={(event) => setSshKeyPath(event.target.value)}
              placeholder="~/.ssh/id_ed25519"
            />
          </Field>
          <Toggle checked={insecureTls} onChange={setInsecureTls} label="Allow self-signed HTTPS" />
          <Toggle checked={enabled} onChange={setEnabled} label="Enabled" />
        </div>
      )}

      {testResult && (
        <p
          className={`rounded-lg border px-3 py-2.5 text-[13px] leading-snug ${
            testResult.ok
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
          }`}
        >
          {testResult.message}
        </p>
      )}

      <div className="flex gap-1.5 pt-1">
        <Button variant="secondary" onClick={() => void test()} disabled={testing}>
          {testing ? 'Testing…' : 'Test connection'}
        </Button>
        <Button variant="primary" className="flex-1" onClick={() => void save()} disabled={saving}>
          {saving ? 'Saving…' : existing ? 'Save changes' : 'Add account'}
        </Button>
      </div>

      {existing && (
        <Button variant="danger" className="w-full" onClick={() => setConfirmingDelete(true)}>
          <Icon name="trash" size={15} /> Remove account
        </Button>
      )}

      {confirmingDelete && existing && (
        <ConfirmDelete
          profile={existing}
          onCancel={() => setConfirmingDelete(false)}
          onConfirm={() => {
            setConfirmingDelete(false)
            void appActions.deleteAccount(existing.id)
          }}
        />
      )}
    </div>
  )
}
