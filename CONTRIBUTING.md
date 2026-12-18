# Contributing to ForgeDeck

Direct pushes to the canonical repository are reserved for maintainers.
Everyone else contributes by pushing a branch to their own fork and opening a
pull request.

## Ground rules

- Every branch on the upstream repository is protected by a GitHub branch ruleset.
- Only people added to the repository (maintainers, with a bypass role) can push
  directly. Everyone else must open a pull request.
- Force pushes and branch deletion are blocked on the upstream repository.

## Workflow for external contributors

1. Fork the repository on GitHub.
2. Clone your fork:

   ```bash
   git clone git@github.com:<you>/forgedeck.git
   cd forgedeck
   npm install
   npm run hooks
   ```

3. Create a branch and make your change:

   ```bash
   git checkout -b my-change
   ```

4. Verify:

   ```bash
   npm run typecheck
   npm test
   npm run lint
   ```

5. Push the branch to your fork and open a pull request:

   ```bash
   git push origin my-change
   ```

   GitHub prints a "Compare & pull request" link, or use `gh pr create`.

## Workflow for collaborators

You have write access, but the ruleset still expects a pull request unless you
are in the bypass list. The normal flow is the same as above without the fork:
branch, push the branch, open a PR.

## Maintainers

Maintainers can push directly. The local guard hook can be bypassed:

```bash
FORGEDECK_MAINTAINER=1 git push
```

## Local guard hook

`.githooks/pre-push` blocks pushes to the protected remote on every branch. It is
a reminder, not enforcement (`git push --no-verify` bypasses any hook). Install it
once per clone:

```bash
npm run hooks        # git config core.hooksPath .githooks
```

By default the protected remote is `upstream` if it exists, otherwise `origin`.
Override it with:

```bash
git config forgedeck.protectedRemote origin
```

## GitHub branch ruleset setup

Repository → Settings → Rules → Rulesets → **New branch ruleset**:

1. **Target branches:** include all branches (`~ALL`).
2. **Rules:**
   - Require a pull request before merging (0 approvals is fine for a solo repo,
     or 1 if you want review).
   - Block force pushes.
   - Restrict deletions.
3. **Bypass list:** add the maintainers team (or individual maintainers). This is
   what allows collaborators to push directly while everyone else must use a PR.

External contributors cannot push to the repository at all without write access,
so the fork → branch → pull request flow is the only path for them.

## Pull request checklist

- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] Tried in the DeskThing emulator at 800x480 for UI changes
- [ ] No tokens, local paths or personal data in the diff
