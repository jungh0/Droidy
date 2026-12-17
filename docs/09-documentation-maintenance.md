# 09 — Documentation Maintenance Policy

## Core Rule: One Change Unit

Code and affected documentation MUST be updated together in the **same commit or pull request**. Documentation is never deferred to a separate follow-up task when behavior, contracts, architecture, data, security, configuration, build, or release workflows change.

## Change-Category → Documentation Mapping

| Change Category | Required Documentation Updates |
| :--- | :--- |
| **Feature added, changed, or removed** | `docs/01-overview.md`, `README.md` (if user-facing), plus relevant frontend/backend doc (`03-frontend.md`, `04-backend-ipc.md`) |
| **Architecture, process lifecycle, or streaming flow change** | `docs/02-architecture.md` |
| **UI screen, component, styling, or i18n locale change** | `docs/03-frontend.md` (and `README.md` screenshots if major UI layout changes) |
| **Tauri IPC command, event, or WebSocket protocol change** | `docs/04-backend-ipc.md` |
| **`AppSettings` field, `settings.json`, AVD `config.ini`, or AppData layout change** | `docs/05-data-model.md` |
| **Build script, dependency, env var, or GitHub Actions release workflow change** | `docs/06-development-and-deployment.md` |
| **Security hardening, bug fix, or new known issue / dead code resolved** | `docs/07-security-and-known-issues.md` (and record resolution in `docs/CHANGELOG.md`) |
| **In-scope file added, moved, renamed, or deleted** | `docs/08-file-index.md` |
| **Material scope, structure, or contract doc update** | `docs/CHANGELOG.md` (newest date first; omit cosmetic-only or recursive changelog entries) |

## Update Workflow & Completion Checklist

1. Treat **code, runtime config, and tests as the source of truth**.
2. Update each fact in its single authoritative doc and link to it elsewhere instead of duplicating prose.
3. Separate **verified behavior** from **inferred intent** and **recommendations**.
4. Never include real credentials, tokens, or personal data in docs or examples.
5. Verify relative links and file index coverage before finishing.

## Justified Exception (`No docs change:`)

When a change truly does not alter any documented behavior, contract, architecture, data model, configuration, security boundary, or file structure (for example, an internal refactor or test-only tweak), state the reason explicitly in the PR/commit summary:

```text
No docs change: <specific reason>
```

## Responsibilities

- **Author**: Updates affected `docs/` pages, `docs/08-file-index.md`, and `docs/CHANGELOG.md` in the same change (or provides a justified `No docs change:` line).
- **Reviewer**: Verifies that code changes and documentation updates match before merging.
