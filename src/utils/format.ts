export const relativeTime = (iso?: string): string => {
  if (!iso) return ''
  const then = new Date(iso).getTime()
  if (!Number.isFinite(then)) return ''
  const diff = Date.now() - then
  const minute = 60_000
  const hour = 60 * minute
  const day = 24 * hour
  if (diff < minute) return 'just now'
  if (diff < hour) return `${Math.floor(diff / minute)}m ago`
  if (diff < day) return `${Math.floor(diff / hour)}h ago`
  if (diff < 30 * day) return `${Math.floor(diff / day)}d ago`
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export const formatCount = (value?: number): string => {
  if (value === undefined || value === null) return '0'
  if (value < 1000) return String(value)
  return `${(value / 1000).toFixed(value < 10_000 ? 1 : 0)}k`
}

export const plural = (count: number, word: string, suffix = 's'): string =>
  `${count} ${word}${count === 1 ? '' : suffix}`

export const initials = (value?: string): string => {
  if (!value) return '??'
  const cleaned = value.replace(/[^a-zA-Z0-9 ]/g, ' ').trim()
  const parts = cleaned.split(/\s+/).filter(Boolean)
  if (parts.length === 0) return value.slice(0, 2).toUpperCase()
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[1][0]).toUpperCase()
}

/** Black or white text depending on the background color's luminance. */
export const contrastText = (hex: string): string => {
  const match = hex.replace('#', '').match(/^([0-9a-f]{6})$/i)
  if (!match) return '#ffffff'
  const value = match[1]
  const r = parseInt(value.slice(0, 2), 16)
  const g = parseInt(value.slice(2, 4), 16)
  const b = parseInt(value.slice(4, 6), 16)
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return luminance > 0.6 ? '#0b0d10' : '#ffffff'
}

export const withAlpha = (hex: string, alpha: number): string => {
  const match = hex.replace('#', '').match(/^([0-9a-f]{6})$/i)
  if (!match) return hex
  const value = match[1]
  const r = parseInt(value.slice(0, 2), 16)
  const g = parseInt(value.slice(2, 4), 16)
  const b = parseInt(value.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

const channelLuminance = (channel: number): number => {
  const value = channel / 255
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

export const relativeLuminance = (hex: string): number => {
  const match = hex.replace('#', '').match(/^([0-9a-f]{6})$/i)
  if (!match) return 0
  const value = match[1]
  const r = channelLuminance(parseInt(value.slice(0, 2), 16))
  const g = channelLuminance(parseInt(value.slice(2, 4), 16))
  const b = channelLuminance(parseInt(value.slice(4, 6), 16))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast ratio, 1 (unreadable) to 21 (black on white). */
export const contrastRatio = (a: string, b: string): number => {
  const first = relativeLuminance(a)
  const second = relativeLuminance(b)
  const [high, low] = first > second ? [first, second] : [second, first]
  return (high + 0.05) / (low + 0.05)
}

export const stripMarkdown = (value?: string): string =>
  (value ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`~-]/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
