# ForgeDeck

A multi-forge Git viewer for [DeskThing](https://deskthing.app) on the Spotify Car Thing.
Keep GitHub, Codeberg, GitLab and any number of Forgejo instances (including plain-HTTP local
ones) in one place: repositories, issues, pull requests, pipeline runs and notifications,
each account color coded so you always know where something came from.

Built for the Car Thing's 800x480 touchscreen, and usable from the DeskThing web client.

## Features

- **Multiple accounts, multiple forges** - GitHub (including GitHub Enterprise), Codeberg,
  GitLab (including self-hosted), and self-hosted Forgejo. The home screen is a grid of accounts; tap one to drill in, or use
  All Profiles to merge everything.
- **Primary + secondary colors per account** - primary is the background of an account's
  items, secondary is their text. Colors are user-selectable everywhere (in-app and in
  DeskThing settings), defaults avoid reusing another account's primary color, and the app
  warns when two accounts share one.
- **Repositories, issues, PRs, pipelines** - each account (or repo) opens a dashboard with
  repos, all issues, pull requests and recent pipeline runs. Tap a repo to scope the same view
  to it.
- **Notifications** - unified inbox, color coded, with a detail view per notification. The
  bubble on the top-right avatar shows unread counts in the affected account's colors (or the
  All Profiles colors when several accounts have notifications).
- **Top-right profile menu** - the current account's picture (or a shared picture you set),
  with a full-screen two-option menu: Switch profile / Notifications.
- **Gestures and history** - swipe right to go back, swipe left to go forward; the header has
  back/forward buttons too.
- **Default profile on start** - optionally boot straight into one account's dashboard; the
  back button still returns to the grid.
- **Actions** - comment, close/reopen issues and PRs, star repositories, mark notifications read.
- **Current project detection** - if you're in a git repository (or have a shell open in one),
  ForgeDeck highlights that project and matches it to the right account. Linux-first, with a
  pinned-folder fallback everywhere.
- **Local HTTP Forgejo** - all API calls run in the DeskThing server on your computer, never in
  the Car Thing browser, so there is no CORS or mixed-content problem.
- **Self-signed HTTPS** - opt in per account.
- **Token storage** - app data file or the OS keyring (when the platform supports it).

## Requirements

- DeskThing server/client 0.11 or newer.
- Node.js 20+ for development.
- Access tokens for the accounts you want to use.

## Install / development

```bash
npm install
npm run dev     # Vite client + DeskThing emulator
npm run build   # produces dist/forgedeck-v<version>.zip
```

Load the packaged zip into DeskThing, or run in dev mode against the emulator at
`http://localhost:3000`.

## Install from GitHub

In DeskThing, open **Downloads / Apps** and use **Add Repository**, then enter:

```
https://github.com/YuseiRun/ForgeDeck
```

ForgeDeck then shows up in the app list and can be installed and updated from there.
Updates are read from the `latest.json` asset of the newest GitHub release.

## Releasing

The easy way: open the repo's **Actions → Release → Run workflow** and pick the version bump
(`patch`, `minor` or `major`). The workflow bumps `package.json` and `deskthing/manifest.json`,
commits, tags `v<version>`, pushes, runs typecheck and tests, builds the app, and publishes a
GitHub release with `forgedeck-v<version>.zip` and `latest.json`.

Or do it by hand:

1. Bump the version in both `package.json` and `deskthing/manifest.json`.
2. Commit and push to `main`.
3. Tag the release and push the tag:

   ```bash
   git tag v0.4.13
   git push origin v0.4.13
   ```

4. The `Release` workflow (`.github/workflows/release.yml`) runs typecheck and tests, builds
   the app, and publishes the release. DeskThing users get the update from it.

Note: the workflow pushes with `GITHUB_TOKEN`. If you protect `main` with a ruleset, add the
GitHub Actions bot to the bypass list (or use a personal access token) so it can push the
version commit.

Other scripts:

```bash
npm run typecheck
npm test
npm run lint
```

## Adding accounts

There are two ways to create accounts:

1. **In the app** - open the avatar menu (top right) or the Accounts tab, then Add account.
2. **In deskthing.app** - use the "New account" group in the ForgeDeck settings: pick the
   forge, fill in name / server URL / token / colors and turn on "Add account now". The fields
   reset afterwards.

Existing accounts are mirrored into DeskThing settings as their own group, so tokens, URLs
and both colors can be edited from the desktop app too.

Fields:

| Field | Notes |
|---|---|
| Forge | GitHub, Codeberg, Forgejo or GitLab |
| Display name | Shown on the account tile and switcher |
| Server URL | `https://github.com`, `https://codeberg.org`, `http://192.168.1.XX:3000`, ... |
| Access token | Stored on the server; never sent back to the UI |
| Primary color | Background of this account's items |
| Secondary color | Text color of this account's items |
| API URL override | Advanced: GitHub Enterprise (`https://host/api/v3`) or a proxy |
| SSH key path | Optional, for SSH clone URLs |
| Allow self-signed HTTPS | Per account |
| Enabled | Hide an account without deleting it |

### Token scopes

Use the least access you need. Each provider has a guide with the exact minimum scopes:

| Forge | Minimum (view only) | With actions | Guide |
|---|---|---|---|
| GitHub | fine-grained: Metadata + Contents + Issues + Pull requests + Actions read, Notifications read; classic: `repo`, `notifications`, `read:user` | add Issues/PR write | [docs/github-access.md](docs/github-access.md) |
| Codeberg | `user` read, `repository` read, `issue` read, `notification` read | add `issue` write, `notification` write | [docs/codeberg-access.md](docs/codeberg-access.md) |
| Forgejo | `user` read, `repository` read, `issue` read, `notification` read | add `issue` write, `notification` write | [docs/forgejo-access.md](docs/forgejo-access.md) |
| GitLab | `read_api` | `api` | [docs/gitlab-access.md](docs/gitlab-access.md) |

Tokens are only ever kept on the DeskThing server. API calls happen server-side.

### Profile pictures

Profile pictures are initialized on application start. If you need your profile picture updated, restart the app.
The picture is downloaded by the server and copied into the app's saved data, so the Car Thing does not need
network access to the forge (and it keeps working offline). The uploaded picture in the settings is used only
for the All Profiles view.

## Settings

Managed in the DeskThing app (the app's Settings screen shows the current values):

- **Refresh interval** - cache TTL for forge data.
- **Zoom / font size** - scales the whole interface (75-160%). Also adjustable in-app from the Settings screen; content stays scrollable at any size.
- **Token storage** - app data file or OS keyring.
- **Default profile on start** - open one account's dashboard on launch instead of the grid.
- **Profile picture (all accounts)** - a shared avatar for the top bar. A copy is stored inside
  the app, so moving or deleting the original file is safe.
- **Open notification in browser** - tapping a notification also opens its page in the default
  browser on the DeskThing host (default on).
- **All Profiles colors** - primary/secondary used by the merged view and mixed bubbles.
- **Detect current project** - terminal/working-directory detection.
- **Pinned project folder** - always show this project instead of detecting.
- **Allow self-signed HTTPS by default** - for newly added accounts.

## How it works

ForgeDeck is a standard DeskThing app: a React client rendered on the device and a
Node/TypeScript server running in DeskThingServer on your computer.

```
src/                 React client (800x480 touch UI)
  stores/appStore.ts  client state + request/response over DeskThing
  components/         shell, lists, detail views, account manager
server/              DeskThing server (runs on your computer)
  index.ts            lifecycle + request router
  store.ts            account metadata, active account, token persistence
  secrets.ts          optional OS keyring (@napi-rs/keyring)
  settings.ts         global settings + per-account settings mirror
  service.ts          aggregation, caching, per-account queues
  providers/          GitHub and Forgejo/Codeberg API adapters
  context.ts          current-project detection
shared/              types shared by both sides
```

Two API families are supported: GitHub REST v3 and the Gitea/Forgejo v1 API
(Codeberg is a Forgejo instance). Everything is normalized into one model
(`RepoSummary`, `IssueSummary`, `PullSummary`, `PipelineRun`, `NotificationItem`), tagged
with the account id, which is what makes the unified views possible.

Requests are cached per account, serialized per account, and rate-limit errors back off
until the reset time. One broken account never blanks the other accounts' data.

## Current project detection

The server looks for a git repository, in order:

1. The pinned project folder setting.
2. The DeskThing server's working directory.
3. On Linux, the working directories of open shells (`/proc/<pid>/cwd`), newest activity first.

It reads the branch and `origin` remote, then matches the host to one of your accounts
(`github.com` to GitHub, `codeberg.org` to Codeberg, any other host to the Forgejo account
with that URL). Detection is read-only and can be turned off.

## Notes and limitations

- This app is a **viewer/manager** for forges. It does not clone, pull or push repositories.
  The optional SSH key path is used for SSH clone URLs only.
- Forgejo notifications and Actions APIs depend on the Forgejo version; unsupported
  endpoints simply hide that section.
- Notifications on Forgejo require a recent version (the API returns 404 on older ones).

## Credits

- App icon: git-branch glyph from [Lucide](https://lucide.dev) (ISC License), recolored.

## License

MIT - see [LICENSE](LICENSE).
