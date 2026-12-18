import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ForgeProfile } from '../../shared/types'
import { ForgejoAdapter } from '../providers/forgejo'
import { GithubAdapter } from '../providers/github'
import { GitlabAdapter } from '../providers/gitlab'

const makeProfile = (overrides: Partial<ForgeProfile>): ForgeProfile => ({
  id: 'p1',
  label: 'Test',
  provider: 'github',
  serverUrl: 'https://github.com',
  primaryColor: '#6e40c9',
  secondaryColor: '#ffffff',
  enabled: true,
  insecureTls: false,
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2024-01-01T00:00:00.000Z',
  ...overrides,
})

const json = (data: unknown, init: ResponseInit = {}): Response =>
  new Response(JSON.stringify(data), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  })

const ghRepo = {
  name: 'DeskThing',
  full_name: 'itsriprod/DeskThing',
  owner: { login: 'itsriprod' },
  description: 'desk thing',
  private: false,
  fork: false,
  archived: false,
  stargazers_count: 1200,
  forks_count: 53,
  open_issues_count: 26,
  language: 'TypeScript',
  default_branch: 'main',
  updated_at: '2024-02-01T00:00:00Z',
  pushed_at: '2024-02-01T00:00:00Z',
  html_url: 'https://github.com/itsriprod/DeskThing',
  clone_url: 'https://github.com/itsriprod/DeskThing.git',
  ssh_url: 'git@github.com:itsriprod/DeskThing.git',
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('GithubAdapter', () => {
  it('maps repos and sends a bearer token', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => json([ghRepo]))
    vi.stubGlobal('fetch', fetchMock)
    const adapter = new GithubAdapter({ profile: makeProfile({}), token: 'gh-token' })

    const repos = await adapter.listRepos()
    expect(repos).toHaveLength(1)
    expect(repos[0]).toMatchObject({
      profileId: 'p1',
      provider: 'github',
      fullName: 'itsriprod/DeskThing',
      stars: 1200,
      openIssues: 26,
      sshUrl: 'git@github.com:itsriprod/DeskThing.git',
    })
    const init = fetchMock.mock.calls[0][1] as RequestInit
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer gh-token')
  })

  it('follows Link pagination', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        json([ghRepo], {
          headers: {
            'content-type': 'application/json',
            link: '<https://api.github.com/user/repos?page=2>; rel="next"',
          },
        }),
      )
      .mockResolvedValueOnce(json([{ ...ghRepo, name: 'second', full_name: 'itsriprod/second' }]))
    vi.stubGlobal('fetch', fetchMock)
    const adapter = new GithubAdapter({ profile: makeProfile({}) })

    const repos = await adapter.listRepos()
    expect(repos.map((repo) => repo.name)).toEqual(['DeskThing', 'second'])
  })

  it('filters pull requests out of the issues list', async () => {
    const baseIssue = {
      number: 1,
      title: 'Real issue',
      state: 'open',
      labels: [],
      comments: 0,
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-02T00:00:00Z',
      html_url: 'https://github.com/o/r/issues/1',
      repository_url: 'https://api.github.com/repos/o/r',
    }
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      json([
        baseIssue,
        { ...baseIssue, number: 2, title: 'PR', pull_request: { url: 'x' }, html_url: 'https://github.com/o/r/pull/2' },
      ]),
    )
    vi.stubGlobal('fetch', fetchMock)
    const adapter = new GithubAdapter({ profile: makeProfile({}) })
    const issues = await adapter.listIssues()
    expect(issues.map((issue) => issue.title)).toEqual(['Real issue'])
  })
})

const fjRepo = {
  name: 'thing',
  full_name: 'chad/thing',
  owner: { login: 'chad' },
  description: null,
  private: true,
  fork: false,
  archived: false,
  stars_count: 3,
  forks_count: 0,
  open_issues_count: 2,
  language: 'Go',
  default_branch: 'main',
  updated_at: '2024-02-01T00:00:00Z',
  html_url: 'http://localhost:3000/chad/thing',
  clone_url: 'http://localhost:3000/chad/thing.git',
  ssh_url: 'git@localhost:chad/thing.git',
}

describe('ForgejoAdapter', () => {
  it('talks to the /api/v1 path of a local http instance', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => json([fjRepo]))
    vi.stubGlobal('fetch', fetchMock)
    const adapter = new ForgejoAdapter({
      profile: makeProfile({ provider: 'forgejo', serverUrl: 'http://localhost:3000' }),
      token: 'fj-token',
    })

    const repos = await adapter.listRepos()
    expect(repos[0]).toMatchObject({ fullName: 'chad/thing', private: true, stars: 3 })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('http://localhost:3000/api/v1/user/repos?page=1&limit=50')
    expect((init.headers as Record<string, string>).Authorization).toBe('token fj-token')
  })

  it('uses codeberg.org as a normal Forgejo instance', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => json([]))
    vi.stubGlobal('fetch', fetchMock)
    const adapter = new ForgejoAdapter({
      profile: makeProfile({ provider: 'codeberg', serverUrl: 'https://codeberg.org' }),
    })
    await adapter.listRepos()
    expect((fetchMock.mock.calls[0] as [string])[0]).toBe('https://codeberg.org/api/v1/user/repos?page=1&limit=50')
  })

  it('returns an empty pipeline list when Actions is not available', async () => {
    const fetchMock = vi.fn(async () => new Response('{"message":"not found"}', { status: 404 }))
    vi.stubGlobal('fetch', fetchMock)
    const adapter = new ForgejoAdapter({ profile: makeProfile({ provider: 'forgejo', serverUrl: 'http://localhost:3000' }) })
    await expect(adapter.listPipelines('chad/thing')).resolves.toEqual([])
  })

  it('returns an empty notification list on old instances', async () => {
    const fetchMock = vi.fn(async () => new Response('{"message":"not found"}', { status: 404 }))
    vi.stubGlobal('fetch', fetchMock)
    const adapter = new ForgejoAdapter({ profile: makeProfile({ provider: 'forgejo', serverUrl: 'http://localhost:3000' }) })
    await expect(adapter.listNotifications()).resolves.toEqual([])
  })
})

const glProject = {
  id: 1,
  name: 'observatory',
  path: 'observatory',
  path_with_namespace: 'owl/observatory',
  description: 'Star charts',
  visibility: 'public',
  star_count: 7,
  forks_count: 1,
  open_issues_count: 4,
  default_branch: 'main',
  web_url: 'https://gitlab.com/owl/observatory',
  http_url_to_repo: 'https://gitlab.com/owl/observatory.git',
  ssh_url_to_repo: 'git@gitlab.com:owl/observatory.git',
  last_activity_at: '2024-02-01T00:00:00Z',
  archived: false,
}

describe('GitlabAdapter', () => {
  it('uses the PRIVATE-TOKEN header and the /api/v4 path', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => json([glProject]))
    vi.stubGlobal('fetch', fetchMock)
    const adapter = new GitlabAdapter({
      profile: makeProfile({ provider: 'gitlab', serverUrl: 'https://gitlab.com' }),
      token: 'gl-token',
    })

    const repos = await adapter.listRepos()
    expect(repos[0]).toMatchObject({ fullName: 'owl/observatory', provider: 'gitlab', stars: 7, private: false })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://gitlab.com/api/v4/projects?membership=true&order_by=updated_at&sort=desc&page=1&per_page=50')
    expect((init?.headers as Record<string, string>)['PRIVATE-TOKEN']).toBe('gl-token')
  })

  it('encodes project paths and reads merge request notes', async () => {
    const calls: string[] = []
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
      calls.push(url)
      if (url.includes('/notes')) {
        return json([{ id: 9, body: 'looks good', author: { username: 'owl' }, created_at: '2024-01-02T00:00:00Z' }])
      }
      return json({
        iid: 3,
        title: 'Fix drift',
        state: 'opened',
        labels: ['bug', { name: 'priority', color: '#ff0000' }],
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-02T00:00:00Z',
        web_url: 'https://gitlab.com/owl/observatory/-/merge_requests/3',
        references: { full: 'owl/observatory#3' },
        source_branch: 'fix/drift',
        target_branch: 'main',
        head_pipeline: { status: 'success' },
        description: 'Fixes the drift',
      })
    })
    vi.stubGlobal('fetch', fetchMock)
    const adapter = new GitlabAdapter({ profile: makeProfile({ provider: 'gitlab', serverUrl: 'https://gitlab.com' }) })

    const detail = await adapter.getPull('owl/observatory', 3)
    expect(detail).toMatchObject({
      number: 3,
      repoFullName: 'owl/observatory',
      headBranch: 'fix/drift',
      baseBranch: 'main',
      checkState: 'success',
      isPullRequest: true,
    })
    expect(detail.labels).toEqual([
      { name: 'bug' },
      { name: 'priority', color: 'ff0000' },
    ])
    expect(detail.commentItems[0]).toMatchObject({ author: 'owl', body: 'looks good' })
    expect(calls[0]).toContain('/projects/owl%2Fobservatory/merge_requests/3')
    expect(calls[1]).toContain('/projects/owl%2Fobservatory/merge_requests/3/notes')
  })

  it('maps to-dos to notifications', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      json([
        {
          id: 5,
          project: { path_with_namespace: 'owl/observatory' },
          target: { title: 'Fix drift' },
          target_type: 'MergeRequest',
          action_name: 'review_requested',
          target_url: 'https://gitlab.com/owl/observatory/-/merge_requests/3',
          state: 'pending',
          created_at: '2024-01-01T00:00:00Z',
          updated_at: '2024-01-02T00:00:00Z',
        },
      ]),
    )
    vi.stubGlobal('fetch', fetchMock)
    const adapter = new GitlabAdapter({ profile: makeProfile({ provider: 'gitlab', serverUrl: 'https://gitlab.com' }) })
    const notifications = await adapter.listNotifications()
    expect(notifications[0]).toMatchObject({
      id: '5',
      repoFullName: 'owl/observatory',
      title: 'Fix drift',
      unread: true,
      type: 'pull',
    })
  })
})
