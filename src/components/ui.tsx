/* eslint-disable react-refresh/only-export-components */
import React, { useEffect, useState } from 'react'
import type { ForgeLabel, ProviderKind } from '../../shared/types'
import { initials } from '../utils/format'

/* ------------------------------- icons ------------------------------- */

const ICON_PATHS: Record<string, React.ReactNode> = {
  home: (
    <>
      <path d="M3 10.8 12 3l9 7.8" />
      <path d="M5 9.5V21h14V9.5" />
    </>
  ),
  repo: (
    <>
      <circle cx="6" cy="6" r="2.2" />
      <circle cx="6" cy="18" r="2.2" />
      <circle cx="18" cy="12" r="2.2" />
      <path d="M6 8.2v7.6" />
      <path d="M8.2 6H12a4 4 0 0 1 4 4v0" />
      <path d="M8.2 18H12a4 4 0 0 0 4-4v0" />
    </>
  ),
  issue: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="2.6" />
    </>
  ),
  pull: (
    <>
      <circle cx="6" cy="6" r="2.2" />
      <circle cx="18" cy="18" r="2.2" />
      <circle cx="18" cy="6" r="2.2" />
      <path d="M6 8.2V15a3 3 0 0 0 3 3h6.8" />
      <path d="M18 8.2v7.6" />
    </>
  ),
  bell: (
    <>
      <path d="M18 8.5a6 6 0 1 0-12 0c0 6.5-2.5 8.5-2.5 8.5h17S18 15 18 8.5" />
      <path d="M13.7 20.5a2 2 0 0 1-3.4 0" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M4.5 21a7.5 7.5 0 0 1 15 0" />
    </>
  ),
  grid: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </>
  ),
  back: <path d="M15 18l-6-6 6-6" />,
  chevron: <path d="M9 18l6-6-6-6" />,
  refresh: (
    <>
      <path d="M21 12a9 9 0 1 1-2.6-6.3" />
      <path d="M21 3v6h-6" />
    </>
  ),
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1.1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.08a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.08a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z" />
    </>
  ),
  plus: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
  trash: (
    <>
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M6 6l1 15h10l1-15" />
    </>
  ),
  star: <path d="m12 3 2.7 5.7 6.3.9-4.6 4.4 1.1 6.2L12 17.3 6.5 20.2l1.1-6.2L3 9.6l6.3-.9z" />,
  comment: <path d="M21 14a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
  check: <path d="M20 6 9 17l-5-5" />,
  x: (
    <>
      <path d="M18 6 6 18" />
      <path d="M6 6l12 12" />
    </>
  ),
  external: (
    <>
      <path d="M14 3h7v7" />
      <path d="M21 3l-9 9" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="M10.9 12.1 21 2" />
      <path d="M18 5l3 3" />
    </>
  ),
  server: (
    <>
      <rect x="3" y="4" width="18" height="6" rx="2" />
      <rect x="3" y="14" width="18" height="6" rx="2" />
      <path d="M7 7h.01M7 17h.01" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  pipeline: <path d="M22 12h-4l-3 9L9 3l-3 9H2" />,
  pause: (
    <>
      <path d="M8 5v14" />
      <path d="M16 5v14" />
    </>
  ),
  play: <path d="M6 3l14 9-14 9V3z" />,
  branch: (
    <>
      <circle cx="6" cy="6" r="2.2" />
      <circle cx="6" cy="18" r="2.2" />
      <circle cx="18" cy="8" r="2.2" />
      <path d="M6 8.2v7.6" />
      <path d="M8.2 6H13a3 3 0 0 1 3 3v.2" />
      <path d="M18 10.2V12a4 4 0 0 1-4 4H8.2" />
    </>
  ),
}

export const Icon = ({
  name,
  size = 20,
  className = '',
  filled = false,
}: {
  name: keyof typeof ICON_PATHS | string
  size?: number
  className?: string
  filled?: boolean
}): React.ReactElement => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    {ICON_PATHS[name] ?? ICON_PATHS.repo}
  </svg>
)

/* ----------------------------- primitives ----------------------------- */

export const inputClass =
  'w-full rounded-lg bg-[#0f141a] border border-[#243040] px-3 py-3 text-[16px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500'

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success'

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-sky-600 text-white border border-sky-500 active:bg-sky-700',
  secondary: 'bg-[#161c24] text-slate-200 border border-[#2a3543] active:bg-[#1e2733]',
  ghost: 'bg-transparent text-slate-300 border border-transparent active:bg-white/5',
  danger: 'bg-rose-500/15 text-rose-300 border border-rose-500/30 active:bg-rose-500/25',
  success: 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 active:bg-emerald-500/25',
}

export const Button = ({
  variant = 'secondary',
  className = '',
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }): React.ReactElement => (
  <button
    className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-4 text-[15px] font-semibold transition-colors disabled:opacity-40 ${BUTTON_VARIANTS[variant]} ${className}`}
    {...props}
  >
    {children}
  </button>
)

export const IconButton = ({
  icon,
  label,
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon: string; label: string }): React.ReactElement => (
  <button
    aria-label={label}
    className={`flex h-12 w-12 items-center justify-center rounded-lg text-slate-300 active:bg-white/10 disabled:opacity-30 ${className}`}
    {...props}
  >
    <Icon name={icon} size={24} />
  </button>
)

export const Spinner = ({ className = '' }: { className?: string }): React.ReactElement => (
  <span
    className={`inline-block h-4 w-4 animate-spin rounded-full border-2 border-slate-500 border-t-transparent ${className}`}
  />
)

export const Skeleton = ({ rows = 4 }: { rows?: number }): React.ReactElement => (
  <div className="space-y-1.5">
    {Array.from({ length: rows }).map((_, index) => (
      <div key={index} className="h-[64px] animate-pulse rounded-xl border border-[#161d25] bg-[#0e1319]" />
    ))}
  </div>
)

export const EmptyState = ({
  icon = 'repo',
  title,
  hint,
  action,
}: {
  icon?: string
  title: string
  hint?: string
  action?: React.ReactNode
}): React.ReactElement => (
  <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center text-slate-400">
    <Icon name={icon} size={34} className="text-slate-600" />
    <p className="text-[16px] font-semibold text-slate-300">{title}</p>
    {hint && <p className="max-w-[460px] text-[14px] leading-relaxed text-slate-500">{hint}</p>}
    {action}
  </div>
)

export const Pill = ({
  children,
  color,
  className = '',
}: {
  children: React.ReactNode
  color?: string
  className?: string
}): React.ReactElement => (
  <span
    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[12px] font-medium leading-none ${className}`}
    style={
      color
        ? { borderColor: `${color}66`, color, backgroundColor: `${color}1a` }
        : { borderColor: '#2a3543', color: '#94a3b8', backgroundColor: '#11161d' }
    }
  >
    {children}
  </span>
)

export const LabelPill = ({ label }: { label: ForgeLabel }): React.ReactElement => (
  <Pill color={label.color ? `#${label.color.replace('#', '')}` : undefined}>{label.name}</Pill>
)

export const PROVIDER_SHORT: Record<ProviderKind, string> = {
  github: 'GH',
  codeberg: 'CB',
  forgejo: 'FJ',
  gitlab: 'GL',
}

export const ProviderBadge = ({
  provider,
  color = '#94a3b8',
  size = 24,
}: {
  provider: ProviderKind
  color?: string
  size?: number
}): React.ReactElement => (
  <span
    className="inline-flex shrink-0 items-center justify-center rounded-md font-bold"
    style={{
      width: size,
      height: size,
      fontSize: size * 0.4,
      color,
      backgroundColor: `${color}22`,
      border: `1px solid ${color}55`,
    }}
  >
    {PROVIDER_SHORT[provider]}
  </span>
)

export const Avatar = ({
  url,
  label,
  size = 44,
  background = '#1e293b',
  color = '#e2e8f0',
  ringPrimary,
  ringSecondary,
}: {
  url?: string
  label?: string
  size?: number
  background?: string
  color?: string
  /** Outer ring color (account primary). */
  ringPrimary?: string
  /** Inner ring color (account secondary). */
  ringSecondary?: string
}): React.ReactElement => {
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [url])

  const inner =
    url && !failed ? (
      <img
        src={url}
        alt=""
        onError={() => setFailed(true)}
        className="h-full w-full rounded-full object-cover"
      />
    ) : (
      <span
        className="flex h-full w-full items-center justify-center rounded-full font-bold"
        style={{ backgroundColor: background, color, fontSize: size * 0.3 }}
      >
        {initials(label)}
      </span>
    )

  if (!ringPrimary) {
    return (
      <span className="shrink-0 overflow-hidden rounded-full" style={{ width: size, height: size }}>
        {inner}
      </span>
    )
  }

  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full"
      style={{ width: size, height: size, backgroundColor: ringPrimary }}
    >
      <span
        className="flex items-center justify-center rounded-full"
        style={{ width: size - 6, height: size - 6, backgroundColor: ringSecondary ?? 'transparent' }}
      >
        <span className="overflow-hidden rounded-full" style={{ width: size - 10, height: size - 10 }}>
          {inner}
        </span>
      </span>
    </span>
  )
}

export const StatusDot = ({ state }: { state?: string }): React.ReactElement => {
  const color =
    state === 'success' || state === 'merged'
      ? '#22c55e'
      : state === 'failure' || state === 'cancelled'
        ? '#ef4444'
        : state === 'pending' || state === 'in_progress' || state === 'queued'
          ? '#eab308'
          : '#64748b'
  return <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
}

export const Field = ({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: React.ReactNode
}): React.ReactElement => (
  <label className="block">
    <span className="mb-1 block text-[13px] font-semibold uppercase tracking-wide text-slate-400">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-[13px] leading-snug text-slate-500">{hint}</span>}
  </label>
)

export const Toggle = ({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (value: boolean) => void
  label: string
}): React.ReactElement => (
  <button
    type="button"
    onClick={() => onChange(!checked)}
    className="flex w-full items-center justify-between rounded-lg border border-[#243040] bg-[#0f141a] px-3 py-2.5 text-left"
  >
    <span className="text-[14px] text-slate-200">{label}</span>
    <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? 'bg-emerald-500' : 'bg-slate-600'}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
    </span>
  </button>
)

export const SectionTitle = ({
  children,
  right,
}: {
  children: React.ReactNode
  right?: React.ReactNode
}): React.ReactElement => (
  <div className="mb-1.5 mt-3 flex items-center justify-between px-1 first:mt-0">
    <h2 className="text-[12px] font-bold uppercase tracking-[0.14em] text-slate-500">{children}</h2>
    {right}
  </div>
)

/* ------------------------------ markdown ------------------------------ */

const renderInline = (text: string): React.ReactNode[] => {
  const nodes: React.ReactNode[] = []
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\)|https?:\/\/[^\s)]+)/g
  let last = 0
  let match: RegExpExecArray | null
  let key = 0
  while ((match = pattern.exec(text))) {
    if (match.index > last) nodes.push(text.slice(last, match.index))
    const token = match[0]
    if (token.startsWith('`')) {
      nodes.push(
        <code key={key++} className="rounded bg-white/10 px-1 py-0.5 font-mono text-[12px] text-amber-200">
          {token.slice(1, -1)}
        </code>,
      )
    } else if (token.startsWith('**')) {
      nodes.push(
        <strong key={key++} className="font-semibold text-slate-100">
          {token.slice(2, -2)}
        </strong>,
      )
    } else if (token.startsWith('[')) {
      const link = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
      nodes.push(
        <a key={key++} href={link?.[2]} target="_blank" rel="noreferrer" className="text-sky-400 underline underline-offset-2">
          {link?.[1]}
        </a>,
      )
    } else {
      nodes.push(
        <a key={key++} href={token} target="_blank" rel="noreferrer" className="text-sky-400 underline underline-offset-2">
          {token}
        </a>,
      )
    }
    last = pattern.lastIndex
  }
  if (last < text.length) nodes.push(text.slice(last))
  return nodes
}

export const Markdown = ({ text, className = '' }: { text?: string; className?: string }): React.ReactElement | null => {
  if (!text) return null
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const blocks: React.ReactNode[] = []
  let i = 0
  let key = 0
  while (i < lines.length) {
    const line = lines[i]
    if (line.trim().startsWith('```')) {
      const code: string[] = []
      i += 1
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        code.push(lines[i])
        i += 1
      }
      i += 1
      blocks.push(
        <pre
          key={key++}
          className="overflow-x-auto rounded-lg border border-[#243040] bg-[#0a0f14] p-2.5 font-mono text-[12px] leading-relaxed text-slate-300"
        >
          <code>{code.join('\n')}</code>
        </pre>,
      )
      continue
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''))
        i += 1
      }
      blocks.push(
        <ul key={key++} className="list-disc space-y-1 pl-5 text-[15px] leading-relaxed text-slate-300">
          {items.map((item, index) => (
            <li key={index}>{renderInline(item)}</li>
          ))}
        </ul>,
      )
      continue
    }
    if (/^#{1,6}\s+/.test(line)) {
      const depth = (line.match(/^#+/) ?? ['#'])[0].length
      blocks.push(
        <p key={key++} className={`font-semibold text-slate-100 ${depth <= 2 ? 'text-[18px]' : 'text-[16px]'}`}>
          {renderInline(line.replace(/^#+\s+/, ''))}
        </p>,
      )
      i += 1
      continue
    }
    if (!line.trim()) {
      i += 1
      continue
    }
    const paragraph: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !lines[i].trim().startsWith('```') &&
      !/^#{1,6}\s/.test(lines[i])
    ) {
      paragraph.push(lines[i])
      i += 1
    }
    blocks.push(
      <p key={key++} className="whitespace-pre-wrap text-[15px] leading-relaxed text-slate-300">
        {renderInline(paragraph.join('\n'))}
      </p>,
    )
  }
  return <div className={`space-y-2 ${className}`}>{blocks}</div>
}
