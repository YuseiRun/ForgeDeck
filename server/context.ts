/**
 * "What project am I in?" detection.
 *
 * The DeskThing server runs on the user's computer, so it can look at the
 * filesystem: the process working directory, and (on Linux) the working
 * directories of open shells. A pinned folder always wins.
 */
import { existsSync, readFileSync, readdirSync, readlinkSync, statSync } from 'node:fs'
import path from 'node:path'
import type { CurrentProject } from '../shared/types'

export interface ParsedRemote {
  host: string
  owner: string
  repo: string
}

export const parseRemoteUrl = (remote: string): ParsedRemote | null => {
  const value = remote.trim()
  if (!value) return null

  let host = ''
  let pathname = ''

  const scpLike = value.match(/^[\w.-]+@([^:/]+):(.+)$/)
  if (scpLike && !value.includes('://')) {
    host = scpLike[1]
    pathname = scpLike[2]
  } else {
    try {
      const url = new URL(value)
      host = url.host
      pathname = url.pathname
    } catch {
      return null
    }
  }

  const segments = pathname
    .replace(/\.git$/, '')
    .split('/')
    .filter(Boolean)
  if (segments.length < 2) return null
  const repo = segments[segments.length - 1]
  const owner = segments[segments.length - 2]
  return { host: host.toLowerCase(), owner, repo }
}

export const findGitRoot = (start: string): string | null => {
  let dir = path.resolve(start)
  while (true) {
    if (existsSync(path.join(dir, '.git'))) return dir
    const parent = path.dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

interface GitInfo {
  branch?: string
  remoteUrl?: string
}

const resolveGitDir = (root: string): string => {
  const gitPath = path.join(root, '.git')
  try {
    if (statSync(gitPath).isDirectory()) return gitPath
    const content = readFileSync(gitPath, 'utf8')
    const match = content.match(/gitdir:\s*(.+)/)
    if (match) return path.resolve(root, match[1].trim())
  } catch {
    // fall through
  }
  return gitPath
}

export const readGitInfo = (root: string): GitInfo => {
  const gitDir = resolveGitDir(root)
  let configDir = gitDir
  try {
    const commonDirFile = path.join(gitDir, 'commondir')
    if (existsSync(commonDirFile)) {
      configDir = path.resolve(gitDir, readFileSync(commonDirFile, 'utf8').trim())
    }
  } catch {
    // ignore
  }

  const info: GitInfo = {}

  try {
    const head = readFileSync(path.join(gitDir, 'HEAD'), 'utf8').trim()
    const match = head.match(/^ref:\s*refs\/heads\/(.+)$/)
    if (match) info.branch = match[1]
    else if (/^[0-9a-f]{7,40}$/i.test(head)) info.branch = head.slice(0, 7)
  } catch {
    // no HEAD
  }

  try {
    const config = readFileSync(path.join(configDir, 'config'), 'utf8')
    let inOrigin = false
    for (const line of config.split('\n')) {
      const section = line.match(/^\s*\[remote\s+"([^"]+)"\]/)
      if (section) {
        inOrigin = section[1] === 'origin'
        continue
      }
      if (/^\s*\[/.test(line)) {
        inOrigin = false
        continue
      }
      const url = line.match(/^\s*url\s*=\s*(.+)$/)
      if (inOrigin && url) {
        info.remoteUrl = url[1].trim()
        break
      }
    }
  } catch {
    // no config
  }

  return info
}

const projectFromPath = (target: string, source: CurrentProject['source']): CurrentProject | null => {
  const root = findGitRoot(target)
  if (!root) return null
  const git = readGitInfo(root)
  const parsed = git.remoteUrl ? parseRemoteUrl(git.remoteUrl) : null
  return {
    path: root,
    name: path.basename(root),
    remoteUrl: git.remoteUrl,
    branch: git.branch,
    host: parsed?.host,
    owner: parsed?.owner,
    repo: parsed?.repo,
    repoFullName: parsed ? `${parsed.owner}/${parsed.repo}` : undefined,
    source,
  }
}

const SHELL_NAMES = new Set(['bash', 'zsh', 'fish', 'sh', 'dash', 'ksh', 'pwsh', 'nu'])

/** Working directories of open shells, most recently active project first. */
const terminalProjectDirs = (): string[] => {
  const scored: Array<{ cwd: string; score: number }> = []
  let pids: string[] = []
  try {
    pids = readdirSync('/proc').filter((entry) => /^\d+$/.test(entry))
  } catch {
    return []
  }
  for (const pid of pids) {
    try {
      const comm = readFileSync(`/proc/${pid}/comm`, 'utf8').trim()
      if (!SHELL_NAMES.has(comm)) continue
      const cwd = readlinkSync(`/proc/${pid}/cwd`)
      const root = findGitRoot(cwd)
      if (!root) continue
      let score = 0
      try {
        score = statSync(path.join(root, '.git', 'index')).mtimeMs
      } catch {
        try {
          score = statSync(root).mtimeMs
        } catch {
          score = 0
        }
      }
      scored.push({ cwd, score })
    } catch {
      // process vanished or permission denied
    }
  }
  const seen = new Set<string>()
  return scored
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.cwd)
    .filter((cwd) => {
      if (seen.has(cwd)) return false
      seen.add(cwd)
      return true
    })
}

export const detectCurrentProject = (pinnedPath?: string): CurrentProject | null => {
  if (pinnedPath && pinnedPath.trim()) {
    const pinned = projectFromPath(pinnedPath.trim(), 'pinned')
    if (pinned) return pinned
  }

  const fromCwd = projectFromPath(process.cwd(), 'working-dir')
  if (fromCwd) return fromCwd

  if (process.platform === 'linux') {
    for (const cwd of terminalProjectDirs()) {
      const project = projectFromPath(cwd, 'terminal')
      if (project) return project
    }
  }

  return null
}
