# Forgejo access

ForgeDeck uses the Gitea/Forgejo v1 API: `<server-url>/api/v1`. Works with Forgejo and
Gitea, including plain-HTTP local instances (`http://192.168.1.XX:3000`).

Create a token at `<server-url>/user/settings/applications` -> **Generate token** (Forgejo)
or **Manage access tokens** (Gitea).

## Minimum scopes

| Category | Access | Needed for |
|---|---|---|
| `user` | Read | profile, avatar, login |
| `repository` | Read | repositories, clone URLs, Actions runs |
| `issue` | Read | issues, pull requests, comments |
| `notification` | Read | unified inbox |

For actions:

| Category | Access | For actions |
|---|---|---|
| `issue` | Read and write | comment, close/reopen issues and PRs |
| `notification` | Read and write | mark notifications read |
| `repository` | Read and write | star/unstar repositories |

Older Gitea versions use scope strings such as `read:user`, `read:repository`,
`write:issue`, `read:notification` - the same mapping applies.

## Local / self-hosted instances

- Server URL is the instance origin, e.g. `http://localhost:3000` or `http://192.168.1.XX:3000`.
- Plain `http://` is supported because all requests run in the DeskThing server, not the
  Car Thing browser (no CORS / mixed content).
- For HTTPS with a self-signed certificate, enable **Allow self-signed HTTPS** on the account.

## Notes

- Pipelines need Forgejo Actions (the runs/tasks API). Older instances return 404 and the CI
  section is simply empty.
- Notifications need a Forgejo version with the notifications API; otherwise the inbox is empty.
