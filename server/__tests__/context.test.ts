import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { findGitRoot, parseRemoteUrl, readGitInfo } from '../context'

const makeRepo = (remote: string, branch = 'main'): string => {
  const dir = mkdtempSync(path.join(tmpdir(), 'forgedeck-'))
  mkdirSync(path.join(dir, '.git'), { recursive: true })
  writeFileSync(path.join(dir, '.git', 'HEAD'), `ref: refs/heads/${branch}\n`)
  writeFileSync(
    path.join(dir, '.git', 'config'),
    `[core]\n\trepositoryformatversion = 0\n[remote "origin"]\n\turl = ${remote}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n`,
  )
  return dir
}

describe('parseRemoteUrl', () => {
  it('parses https remotes', () => {
    expect(parseRemoteUrl('https://github.com/itsriprod/DeskThing.git')).toEqual({
      host: 'github.com',
      owner: 'itsriprod',
      repo: 'DeskThing',
    })
  })

  it('parses scp-like ssh remotes', () => {
    expect(parseRemoteUrl('git@codeberg.org:chad/forgedeck.git')).toEqual({
      host: 'codeberg.org',
      owner: 'chad',
      repo: 'forgedeck',
    })
  })

  it('parses ssh URLs with ports and subpaths', () => {
    expect(parseRemoteUrl('ssh://git@192.168.1.xx:2222/git/team/project.git')).toEqual({
      host: '192.168.1.xx:2222',
      owner: 'team',
      repo: 'project',
    })
  })

  it('parses plain http remotes for local forgejo', () => {
    expect(parseRemoteUrl('http://localhost:3000/chad/thing.git')).toEqual({
      host: 'localhost:3000',
      owner: 'chad',
      repo: 'thing',
    })
  })

  it('rejects nonsense', () => {
    expect(parseRemoteUrl('')).toBeNull()
    expect(parseRemoteUrl('not a url')).toBeNull()
  })
})

describe('git detection', () => {
  it('walks up to the repo root and reads branch + origin', () => {
    const repo = makeRepo('git@github.com:owner/project.git', 'feature/x')
    const nested = path.join(repo, 'a', 'b')
    mkdirSync(nested, { recursive: true })

    expect(findGitRoot(nested)).toBe(repo)
    const info = readGitInfo(repo)
    expect(info.branch).toBe('feature/x')
    expect(info.remoteUrl).toBe('git@github.com:owner/project.git')
  })

  it('returns null outside a repo', () => {
    const empty = mkdtempSync(path.join(tmpdir(), 'forgedeck-empty-'))
    expect(findGitRoot(empty)).toBeNull()
  })

  it('follows a worktree .git file', () => {
    const repo = makeRepo('https://codeberg.org/chad/worktree.git')
    const worktree = mkdtempSync(path.join(tmpdir(), 'forgedeck-wt-'))
    const gitDir = path.join(repo, '.git', 'worktrees', 'wt')
    mkdirSync(gitDir, { recursive: true })
    writeFileSync(path.join(gitDir, 'HEAD'), 'ref: refs/heads/wt-branch\n')
    writeFileSync(path.join(gitDir, 'commondir'), '../..\n')
    writeFileSync(path.join(worktree, '.git'), `gitdir: ${gitDir}\n`)

    const info = readGitInfo(worktree)
    expect(info.branch).toBe('wt-branch')
    expect(info.remoteUrl).toBe('https://codeberg.org/chad/worktree.git')
  })
})
