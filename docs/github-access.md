# GitHub access

ForgeDeck uses the GitHub REST API with a personal access token (PAT). Create one at
<https://github.com/settings/tokens> (classic) or <https://github.com/settings/personal-access-tokens>
(fine-grained).

## Minimum: fine-grained token (recommended)

**Repository access:** only select repositories you want ForgeDeck to see.

**Repository permissions:**

| Permission | Access | Needed for |
|---|---|---|
| Metadata | Read | mandatory for every token |
| Contents | Read | repositories, clone URLs |
| Issues | Read | issues, comments, labels |
| Pull requests | Read | pull requests |
| Actions | Read | pipeline runs |

Add **Issues: Read and write** and **Pull requests: Read and write** only if you want to
comment on or close issues/PRs from ForgeDeck. Starring a repo needs no extra repo permission
(it is a user-level action).

**Account permissions:**

| Permission | Access | Needed for |
|---|---|---|
| Notifications | Read | the unified inbox and marking notifications read |

Note: if an organization owns the repositories, the organization has to approve the token.

## Minimum: classic token

| Scope | Needed for |
|---|---|
| `read:user` | your profile, avatar, login |
| `repo` | private repositories (use `public_repo` if you only need public ones) |
| `notifications` | inbox, mark as read |

`workflow` is not required to read Actions runs. Public-only browsing works with
`public_repo` + `read:user`.

## Feature to scope map

| Feature | Fine-grained | Classic |
|---|---|---|
| Repos, stars, languages | Metadata + Contents: Read | `repo` / `public_repo` |
| Issues, PRs, comments | Issues / Pull requests: Read (or write) | `repo` |
| Pipeline runs | Actions: Read | `repo` |
| Notifications | Notifications: Read | `notifications` |

## GitHub Enterprise

Set the account's Server URL to your enterprise host (`https://ghe.example.com`) and, if the
API lives elsewhere, the API URL override to `https://ghe.example.com/api/v3`. Self-signed
certificates can be allowed per account.
