# Fork Changes vs Upstream Baseline

Baseline: upstream `main` commit `23ddf80` (`chore(release): prepare obsidian vault 0.2.3`, 2026-05-07).

Reproduce the audit diff and behavior list:

```bash
git log --oneline 23ddf80..HEAD
git diff --stat 23ddf80..HEAD
git diff 23ddf80..HEAD -- src package.json
```

## Behavior differences

| Commit area | Change | User-visible behavior | Safety impact |
| --- | --- | --- | --- |
| `test:` Windows portability | Symlink security tests skip only when the OS rejects symlink creation (EPERM); source-scan test normalizes path separators. | `npm run check` passes on unprivileged Windows; symlink tests still run fully on Linux CI. | No production behavior change. |
| `@earendil-works` namespace | Pi SDK imports, peer deps, and dev deps moved to `@earendil-works/*` (from upstream PR #1 by Eugen Schmalz; original commit authorship preserved). | Extension loads against current Pi without relying on the legacy `@mariozechner/*` loader alias. | None; same ExtensionAPI surface. |
| `fix(path-safety)` | `normalizeVaultRelativePath` rejects segments with a URI scheme or Windows drive prefix (`file:C:/...`, `file:///...`, `C:relative.md`). | Obsidian CLI 1.15 `recents`/`files` entries pointing outside the vault are dropped instead of appearing as vault-relative paths; no absolute local path leak. | Stricter path validation; no relaxation. |
| `fix(retrieval)` CJK queries | Query normalization preserves Unicode letters/numbers (`\p{L}\p{N}`) and CJK terms support substring matching. | Pure-Chinese queries rank relevant notes instead of collapsing to empty profile/`no_match`. | None; pure ranking fix. |
| `feat(retrieval)` active note | `obsidian_retrieve` calls the existing read-only Obsidian CLI `file` command with no path argument, returns `activeNote: { path, title? }`, and seeds it as a low-weight recency candidate. | Agents can see the currently open note context; unsafe active paths are ignored. No change to `note`/`relationships` explicit-path rules. | Read-only, single active-file lookup; no broad scan; validated with `normalizeVaultRelativePath`. |
| `test(smoke)` | Temporary-vault smoke suite + opt-in real-vault smoke. | `npm run smoke` verifies all 8 tools, `activeNote`, redaction, and session invariants without touching a real vault. | Enforces existing safety guarantees; real-vault mode only reads/`dryRun`s. |
| docs/CI/templates | README fork notice/differences, independent CHANGELOG, version `0.3.0-fork.1`, fork security/release wording, CI, issue/PR templates, `CONTRIBUTING.md`, `MAINTAINING.md`, `docs/UPSTREAM.md`. | Fork is clearly identified; package not published to npm under upstream name. | SECURITY.md security model unchanged. |

## Explicitly unchanged boundaries

- No shell execution; `spawn` remains centralized in `src/obsidian-cli.ts` with `shell:false` and a read-only command allowlist.
- No network calls.
- No overwrite, auto-rename, link rewriting, templates, batch execution, or broad vault/backlink scans.
- Human approval remains required for non-destructive mutations (`Auto-write this session` is session-local), and destructive approval remains separate (`obsidian_destroy`).
- Redaction rails and path containment checks (`path-safety.ts`, `target-lock.ts`) keep the same model; the path-safety change only tightens rejection.

## Real-environment audit findings (Obsidian CLI 1.15.1 / Pi 1.10.0)

- Obsidian CLI `format=json` is not consistently honored: `files`, `search`, and `recents` returned plain text while `tags`/`outline` returned JSON. The adapter's tolerant parsers handle both; new commands/parsers should be checked against live output.
- `recents` can emit `file:C:/...` entries for files outside the vault (also affected the upstream baseline). Fixed by the stricter path safety change.
- Active note is per-vault and comes from the CLI default-active-file behavior (`file` with no path). Auto-detect chooses the newest `open` vault in `obsidian.json`; on the audit machine the newest vault had no active note while `Cv` did. Users can pin a vault with `/obsidian-vault set-vault`.
- `obsidian_retrieve` Chinese-query ranking originally collapsed to zero scores because `normalizeText` stripped CJK; fixed in this fork with Unicode-aware normalization and CJK substring matching (verified against real `Cv` notes).
- Upstream PR #1 (`Support @earendil-works Pi namespace`) was open with no maintainer activity at audit time; this fork adopted the equivalent change.
