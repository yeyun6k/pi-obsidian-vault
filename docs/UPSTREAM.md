# Upstream Sync Policy

- **Upstream remote:** `upstream` -> `https://github.com/itscool2b/pi-obsidian-vault.git`
- **Fork remote:** `origin` -> `https://github.com/YOUR_GITHUB_USER/pi-obsidian-vault.git` (add once the fork repository exists; replace placeholder)
- **Baseline:** `23ddf80` (upstream 0.2.3, 2026-05-07)
- **Policy:** conservative, manual sync. No force-push on `main` or any public branch.

## When and how to sync

1. Fetch upstream and inspect what changed:

```bash
git fetch upstream --tags
git log --oneline 23ddf80..upstream/main
git diff --stat 23ddf80..upstream/main
```

2. Classify upstream changes:
   - **Security fixes / safety model changes:** highest priority; review diff line by line, especially `SECURITY.md`, `src/path-safety.ts`, `src/target-lock.ts`, `src/index.ts`, `src/obsidian-cli.ts`.
   - **Pi/Obsidian compatibility fixes:** evaluate with real Pi/Obsidian versions; preserve fork naming/versions.
   - **Features/docs:** decide based on fork maintenance scope (compatibility fixes + small safety-compatible features).

3. Create a sync branch (never rewrite public history):

```bash
git switch -c sync/upstream-YYYYMMDD
# preferred: merge upstream/main (preserves published history)
git merge upstream/main
# or cherry-pick selected commits with -x to keep provenance
```

4. Resolve conflicts carefully:
   - Keep fork changes: `@earendil-works/*` namespace, `activeNote`, stricter path-safety checks, Windows test portability, fork version `x.y.z-fork.N`, fork metadata placeholders/URLs, docs fork notices.
   - Keep `LICENSE` and author attribution intact.
   - Do not drop upstream regression tests; reconcile with fork tests.

5. Verify (see MAINTAINING.md for details):

```bash
npm ci
npm run check
npm run smoke
npm run pack:check
# opt-in real vault check when Obsidian CLI behavior is involved:
OBSIDIAN_SMOKE_REAL=1 OBSIDIAN_SMOKE_VAULT="/path/to/vault" npm run smoke
```

6. Update `CHANGELOG.md` (fork section) and `docs/FORK_CHANGES.md`; commit with conventional message, e.g. `sync: merge upstream/main into fork (YYYY-MM-DD)`. Push via PR; no force-push.

## Upstream PR #1 note

Upstream PR #1 (`Support @earendil-works Pi namespace`, author Eugen Schmalz) was still open at audit time. This fork already contains the equivalent change (commit preserving original authorship). If upstream merges it, keep one copy during sync and avoid duplicate package.json edits.

## If upstream resumes releases

- Never reuse an upstream version number for a fork build. Fork versions remain `<upstream-base>-fork.N` or the next fork line, documented in `CHANGELOG.md`.
- Reconcile tags: keep upstream tags; add fork tags only when the fork has a concrete release.
- Re-check whether the fork is still needed; if upstream adopts the same fixes, prefer reducing fork diff over maintaining redundant changes.
