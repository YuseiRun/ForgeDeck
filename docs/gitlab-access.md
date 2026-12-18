# GitLab access

ForgeDeck uses the GitLab REST API v4: `<server-url>/api/v4`. Works with gitlab.com and
self-hosted GitLab.

Create a token at <https://gitlab.com/-/user_settings/personal_access_tokens> (or
`<server-url>/-/user_settings/personal_access_tokens`).

## Minimum scopes

| Scope | Needed for |
|---|---|
| `read_api` | viewing: profile, projects, issues, merge requests, pipelines, to-dos |

Use `api` instead if you want ForgeDeck's actions:

| Scope | Needed for |
|---|---|
| `api` | comment, close/reopen issues and MRs, star/unstar, mark to-dos done |

`read_user` is not needed: `read_api` already covers `GET /user`.

## Notes

- Server URL: `https://gitlab.com` or your self-hosted origin. The `/api/v4` path is added
  automatically; use the API URL override if your instance is behind a path-based proxy.
- The notification inbox is driven by GitLab **to-dos** (`/todos`).
- Merge request check status comes from the MR's head pipeline.
- Self-signed HTTPS can be allowed per account.
