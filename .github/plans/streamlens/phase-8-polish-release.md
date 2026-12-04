# Phase 8 — Polish, UX & Release

**Goal:** Polish the product, improve performance/accessibility, and publish to the Marketplace.

**Dependencies:** Phases 3, 5, 6, 7

**Status:** ✅ Done. Published to the VS Code Marketplace and Open VSX from v1.0.0 (2026-11-30). Later
releases: v1.1.0 (2026-11-30) and v1.2.0 (2026-12-04). Every `v*` tag runs `.github/workflows/release.yaml`:
lint → type-check → build → `vsce package` → Marketplace (OIDC) → Open VSX → GitHub Release with the
`.vsix`. Release notes are generated on GitHub Releases instead of a `CHANGELOG.md` file.

## Scope
- **UX polish**: consistent empty/error/loading (skeleton) states, theme compatibility, iconography,
  keyboard navigation, and accessibility (ARIA, contrast).
- **Performance**: list virtualization, pagination, connection pool settings, and reduced
  unnecessary re-rendering/queries.
- **Settings**: user settings through `contributes.configuration` (default serializer,
  consume limits, theme preferences).
- **Documentation**: README (features + GIFs), user guide, contributing guide.
- **Packaging & release**: extension icon, screenshots, packaging with `vsce`,
  Marketplace listing, CHANGELOG, and versioning.
- **Optional**: opt-in telemetry (errors/performance), CI (lint+test+package).

## Deliverables
- A release-ready `.vsix` package and Marketplace listing materials.
- Complete documentation and CHANGELOG.

## Acceptance Criteria
- [x] All screens display empty/error/loading states consistently.
- [x] The UI remains responsive with large data sets.
- [x] `vsce package` completes cleanly; the `.vsix` installs and runs in a clean VS Code instance.
- [x] The README explains features with screenshots/GIFs. *(Demo GIFs live in `resources/demo/`
      and are excluded from the `.vsix` via `.vscodeignore`.)*

## Risks / Notes
- If telemetry is added, privacy and opt-in requirements must be clarified.
- Prepare the Marketplace publisher account and icon/license requirements in advance.
