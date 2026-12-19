# Contributing

Thanks for helping maintain this fork of `pi-obsidian-vault`. This fork prioritizes **compatibility fixes and small, security-model-compatible changes**. Upstream project: <https://github.com/itscool2b/pi-obsidian-vault>.

## Before you start

1. Read [SECURITY.md](./SECURITY.md). The security model is non-negotiable: no shell, no network, no overwrite, separated human approval for mutations and destruction, redacted output, no broad scans/dumps, no link rewriting.
2. Read [MAINTAINING.md](./MAINTAINING.md) for the architecture map and maintenance red lines.
3. For anything non-trivial, open an issue first (or a draft PR) describing the behavior change and safety impact.

## Development setup

Requirements: Node.js 22/24 (CI matrix), npm, git. Obsidian Desktop + Obsidian CLI are only needed for real-vault manual checks.

```bash
git clone https://github.com/YOUR_GITHUB_USER/pi-obsidian-vault.git
cd pi-obsidian-vault
npm ci
npm run check
npm run smoke
npm run pack:check
```

- `npm run check` = `tsc --noEmit` + full Vitest suite.
- `npm run smoke` = temporary-vault smoke covering all eight tools, `activeNote`, redaction, and session invariants.
- `npm run pack:check` = verifies `npm pack --dry-run` contents.
- Real-vault smoke is opt-in/manual and must stay read-only + `dryRun` only:

```bash
OBSIDIAN_SMOKE_REAL=1 OBSIDIAN_SMOKE_VAULT="/path/to/vault" npm run smoke
```

Never include vault roots, absolute local paths, private vault content, or secrets in issues/PRs/commits.

## Change rules

- Preserve the public tool surface and safety boundaries unless the change is explicitly about them.
- Security-sensitive areas (`src/path-safety.ts`, `src/target-lock.ts`, approval flow in `src/index.ts`, `src/obsidian-cli.ts` command allowlist/spawn): keep changes minimal and include focused tests.
- Committed tests must use temporary/disposable vaults only.
- Add or update tests for every behavior fix. Prefer a failing test first, then the minimal implementation.
- Use conventional commit subjects compatible with upstream history, e.g. `fix(path-safety): ...`, `feat(retrieval): ...`, `test(smoke): ...`, `docs: ...`.
- Update `CHANGELOG.md` for user-visible changes. Update `README.md`, `SECURITY.md`, `RELEASE.md`, and `MAINTAINING.md` when they are affected.
- Keep `package.json` version policy: fork versions use `x.y.z-fork.N` and never reuse/impersonate an upstream version. Do not publish to npm under the upstream package name.

## Upstream relationship

This fork keeps the original git history, author attribution, and MIT `LICENSE`. Upstream synchronization is conservative and documented in [docs/UPSTREAM.md](./docs/UPSTREAM.md). Do not force-push public branches (`main` or any shared branch).

## Pull requests

Use the PR template. A PR is ready when `npm run check`, `npm run smoke`, and `npm run pack:check` pass, and the safety checklist is honestly completed. CI runs Ubuntu + Windows on Node 22 and 24.
