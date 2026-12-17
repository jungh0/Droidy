# Droidy Documentation

- **Analysis date**: 2026-12-17
- **Inspected revision**: `3016b56` (`main`, tag `v0.1.0`)
- **Coverage mode**: Full pass over all first-party source, config, script, workflow, and documentation files (see [08-file-index.md](08-file-index.md) for exact read vs. grouped vendored/generated coverage)

## Recommended Reading Order

1. [01-overview.md](01-overview.md) — Product scope, technology stack, implemented vs. partial features, repository map
2. [02-architecture.md](02-architecture.md) — Tauri v2 + Rust + QEMU + `scrcpy` + WebCodecs architecture and critical runtime flows
3. [03-frontend.md](03-frontend.md) — React 19 UI shell, state, WebCodecs canvas, Liquid Glass components, and 15-locale i18n
4. [04-backend-ipc.md](04-backend-ipc.md) — All 18 Tauri IPC commands, backend events, and the local WebSocket binary protocol
5. [05-data-model.md](05-data-model.md) — `AppSettings` schema, `%LOCALAPPDATA%\Droidy` layout, and AVD `config.ini` generation
6. [06-development-and-deployment.md](06-development-and-deployment.md) — Local dev/build/test commands, environment variables, and GitHub Actions release pipeline
7. [07-security-and-known-issues.md](07-security-and-known-issues.md) — Observed security posture, runtime caveats, dead code, and code-vs-docs findings
8. [08-file-index.md](08-file-index.md) — Complete repository file index and exclusion rules
9. [09-documentation-maintenance.md](09-documentation-maintenance.md) — Same-change documentation policy and update matrix
10. [CHANGELOG.md](CHANGELOG.md) — Material documentation and code-alignment history

## Task Shortcuts

| Task | Start Here |
| :--- | :--- |
| Understand how Droidy boots & streams Android | [02-architecture.md](02-architecture.md) |
| Add or modify a UI screen, toolbar button, or translation | [03-frontend.md](03-frontend.md) |
| Add or change a Tauri command, event, or scrcpy control packet | [04-backend-ipc.md](04-backend-ipc.md) |
| Change persisted settings or AVD `config.ini` generation | [05-data-model.md](05-data-model.md) |
| Build installers, run tests, or cut a GitHub Release | [06-development-and-deployment.md](06-development-and-deployment.md) |
| Review security boundaries, bugs, or technical debt | [07-security-and-known-issues.md](07-security-and-known-issues.md) |
| Add, move, or delete repository files | [08-file-index.md](08-file-index.md) & [09-documentation-maintenance.md](09-documentation-maintenance.md) |

## Documentation Conventions

- **Verified behavior vs. inference**: Statements without qualification describe behavior directly observed in code, manifests, or tests at the inspected revision. Design rationale or recommendations are explicitly labeled as **Inferred intent** or **Recommendation**.
- **Sensitive data**: Documentation never includes real credentials, tokens, or personal user data; only key names, paths, and boundaries are documented.
- **Maintenance**: Code and affected documentation are updated together in the same commit or PR. See [09-documentation-maintenance.md](09-documentation-maintenance.md) and [CHANGELOG.md](CHANGELOG.md).
