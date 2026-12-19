## Summary

<!-- What changed and why? Keep the change small and focused. -->

## Type of change

- [ ] Bug fix / compatibility fix
- [ ] Security hardening (with tests)
- [ ] Documentation / maintenance
- [ ] Other (explain)

## Safety model checklist (required)

- [ ] Does not add shell execution, network calls, broad scans, overwrite, autonomous destructive behavior, or link rewriting.
- [ ] Does not weaken `SECURITY.md`, `src/path-safety.ts`, `src/target-lock.ts`, or approval separation in `src/index.ts`.
- [ ] Any path-safety / lock / approval change is minimal and covered by tests.

## Verification

- [ ] `npm run check` passes locally
- [ ] `npm run smoke` passes (temporary vault)
- [ ] `npm run pack:check` passes (when package metadata/files change)
- [ ] If real-vault smoke was run, it was opt-in/read-only/dryRun only and no real vault path/secrets are included in this PR.

## Documentation

- [ ] Updated `CHANGELOG.md` for user-visible changes
- [ ] Updated `README.md` / `SECURITY.md` / `RELEASE.md` / `MAINTAINING.md` where needed
- [ ] Commit messages follow conventional commits style used by upstream

## Notes for maintainers

<!-- Risk, rollback, follow-ups, upstream relationship. -->
