# Codeberg access

Codeberg runs Forgejo, so ForgeDeck uses the same Gitea/Forgejo v1 API
(`https://codeberg.org/api/v1`). The token scopes are identical to Forgejo's.

Create a token at <https://codeberg.org/user/settings/applications> -> **Generate token**.

## Minimum scopes

Forgejo tokens use read/write pairs per category:

| Category | Access | Needed for |
|---|---|---|
| `user` | Read | profile, avatar, login |
| `repository` | Read | repositories, clone URLs, Actions runs |
| `issue` | Read | issues, pull requests, comments |

Add:

| Category | Access | For actions |
|---|---|---|
| `issue` | Read and write | comment, close/reopen issues and PRs |
| `notification` | Read and write | inbox, mark notifications read |
| `repository` | Read and write | starring repositories |

`notification` read is only needed if you want the inbox at all. On older Codeberg/Forgejo
versions without the notifications API, ForgeDeck hides the inbox.

## Notes

- Server URL: `https://codeberg.org` (the API path is added automatically).
- Codeberg only hosts one instance; use a Forgejo account for self-hosted instances.
- If a token has no `user` read scope, the account still works but shows no username/avatar.
