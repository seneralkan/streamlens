# Phase 8 — Polish, UX & Release

**Goal:** Polish the product, improve performance/accessibility, and publish to the Marketplace.

**Dependencies:** Phases 3, 5, 6, 7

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
- [ ] All screens display empty/error/loading states consistently.
- [ ] The UI remains responsive with large data sets.
- [ ] `vsce package` completes cleanly; the `.vsix` installs and runs in a clean VS Code instance.
- [ ] The README explains features with screenshots/GIFs.

## Risks / Notes
- If telemetry is added, privacy and opt-in requirements must be clarified.
- Prepare the Marketplace publisher account and icon/license requirements in advance.
