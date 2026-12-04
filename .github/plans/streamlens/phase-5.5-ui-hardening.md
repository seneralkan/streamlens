# Phase 5.5 — UI/UX Hardening (Interstitial)

**Goal:** Address cross-cutting UI/UX debt discovered after Phases 1–5, before starting
Schema Registry. Fix concrete usability bugs (scroll, single-panel limitation), establish
brand identity (logo), introduce internationalization (i18n), and raise the visual/theme
quality bar (semantic tokens, collapsible/resizable panels).

**Dependencies:** Phases 1–5 (all shipped screens are affected)

**Why now (before Phase 6):** These items are foundational. i18n, the panel architecture,
and the semantic-token/theme layer should be in place *before* we add new Schema Registry
screens — otherwise Phase 6 (and 7/8) would be built on the old singleton/hardcoded-string
foundation and require rework.

---

## Scope

### 1. Scroll fix for Consumer & Producer windows  *(bug — highest priority)*
**Symptom:** In the Message Consumer and Message Producer views the content cannot be
scrolled; long tables/config panels get clipped.

**Root cause (confirmed):** The App root wrapper
[`App.tsx`](../../../webview-ui/src/App.tsx) renders every screen inside
`<div className="font-vscode text-vscode-fg p-6">`, which has **no bounded height**. The
consumer/producer layouts rely on `flex flex-1 min-h-0` + `overflow-y-auto`, which only
produce a scroll container when an ancestor has a fixed height. Because the root just grows
with content, the `overflow-y-auto` regions never receive a constrained height and never scroll.

**Approach:**
- Make the app root a full-viewport flex column: `h-screen w-screen flex flex-col overflow-hidden`
  (leveraging the existing `html,body,#root { height:100% }` in `index.css`).
- Move the `p-6` padding **into** the individual "document" screens (welcome, cluster form,
  overview, topic/group detail) rather than the shared root, so full-bleed screens
  (MessageViewer, ProducerView) can own their own layout and scroll regions.
- Verify each screen: short-content screens still look correct; consumer/producer tables and
  config asides scroll independently.

### 2. Multi-panel architecture (concurrent operations)  *(architecture)*
**Symptom:** Topic detail, Consumer Group, Consumer, and Producer views are **singleton**.
Opening a new operation overwrites the current one on the same editor tab. You cannot consume
from one topic while producing to another (no multi-tasking).

**Root cause (confirmed):** [`StreamLensPanel`](../../../src/panels/streamLensPanel.ts) keeps a
single `static current` instance and `navigate()` rewrites the route of that one panel. The
`MessageConsumerController` / `MessageProducerController` are also single shared instances, so
even with multiple panels the sessions would collide.

**Approach:**
- Convert `StreamLensPanel` from a singleton into a **registry** keyed by a stable panel key
  derived from the route identity, e.g.:
  - `streamlens.overview:<clusterId>`
  - `streamlens.topic:<clusterId>:<topic>`
  - `streamlens.group:<clusterId>:<groupId>`
  - `streamlens.consumer:<clusterId>:<topic>`
  - `streamlens.producer:<clusterId>:<topic>`
- On open: if a panel with that key exists → `reveal()` it; otherwise create a **new**
  `WebviewPanel` with a unique, human-readable `title` (e.g. `Consume · orders`,
  `Produce · orders`, `Topic · orders`) and open it `ViewColumn.Active`/`Beside`.
- Keep the lightweight, host-driven screens (welcome, cluster form, create topic) in a single
  reusable "primary" panel; give the long-lived operational screens (topic detail, group,
  consumer, producer) their own dedicated panels.
- **Per-panel sessions:** give each consumer/producer panel its own session instance (per-panel
  controller or a session-id keyed manager) so concurrent consume+produce don't share one
  ephemeral group/producer. Wire lifecycle cleanup on each panel's `onDidDispose`.
- Regression-check: the overview reconnect-storm fix (status handler pushes snapshot only, never
  reconnects) must be preserved per panel.

### 3. Custom StreamLens brand logo  *(branding)*
**Symptom:** The current icon reads as a generic/"Kafka-like" graph mark; there is no distinct
StreamLens brand.

**Current state:** [`resources/streamlens.svg`](../../../resources/streamlens.svg) is a generic
3-node graph; `Welcome.tsx` shows no brand logo; `package.json` has no top-level Marketplace
`icon`.

**Approach:**
- Design a distinct StreamLens mark (stream/lens motif) as a monochrome `currentColor` SVG for
  the Activity Bar / views (theme-adaptive), plus a full-color variant.
- Add a **128×128 PNG** Marketplace icon and reference it via top-level `"icon"` in `package.json`.
- Render the brand logo in the Welcome screen header.
- Keep all icons theme-aware (respect light/dark/high-contrast).

### 4. Internationalization (i18n)  *(feature)*
**Symptom:** All UI strings are hardcoded (currently Turkish) in both the host and the webview.

**Approach:**
- Introduce a small, dependency-light i18n layer:
  - **Webview:** a typed `t(key, params?)` helper backed by JSON locale bundles
    (`webview-ui/src/i18n/{en,tr}.json`), with a React context/provider. Locale chosen from
    `vscode.env.language` passed in at bootstrap (via the initial HTML/message), fallback `en`.
  - **Host:** use VS Code's `vscode.l10n` (bundle `l10n/bundle.l10n.json` + `package.nls.json`
    for manifest strings) for command titles, notifications, and menu labels.
- Externalize existing strings from all components and controllers into keys.
- Ship **English (default)** and **Turkish** bundles; structure so new locales are drop-in.
- Add a user setting (optional) to override the locale, else follow VS Code UI language.

### 5. Form architecture & visual separation (semantic tokens)  *(polish)*
**Symptom:** Forms are static; visual separation between inputs/buttons/cards is weak, and
contrast can degrade across theme switches.

**Approach:**
- Refactor `ClusterForm` (and reuse the pattern in Create Topic / config editors) into a
  **collapsible + resizable section** architecture: grouped `<section>` cards with headers that
  can expand/collapse; sensible min/preferred widths.
- Strengthen the Tailwind **semantic token bridge**: introduce role-based tokens
  (surface / surface-raised / border-strong / focus-ring / danger / success) mapped to WCAG-safe
  VS Code theme variables, so borders and backgrounds stay legible in light/dark/high-contrast.
- Ensure visible focus states, adequate contrast, and consistent card separation across themes.
- Validate against light, dark, and a high-contrast theme.

---

## Deliverables
- Consumer/Producer (and all screens) scroll correctly at any content length.
- Multiple operational panels open concurrently as separate editor tabs with unique titles;
  concurrent consume + produce works without session collisions.
- A distinct StreamLens SVG logo (theme-aware) + 128×128 Marketplace PNG icon wired in.
- i18n layer with `en` (default) + `tr` bundles; no hardcoded user-facing strings remain in
  the migrated screens.
- Collapsible/resizable form sections and a hardened semantic-token theme layer.

## Acceptance Criteria
- [x] Consumer & Producer views scroll independently (config aside + data table) with no clipping.
- [x] Opening a consumer for topic A and a producer for topic B yields **two** editor tabs, both
      live simultaneously, each with its own session and a descriptive title.
- [x] Re-opening the same operation reveals the existing tab instead of creating a duplicate.
- [x] The Activity Bar/view icon and Welcome header show the new StreamLens logo; `vsce`-style
      packaging picks up the 128×128 icon.
- [x] Switching VS Code UI language between `en` and `tr` changes all migrated UI strings; unknown
      locales fall back to `en`.
- [x] Forms render as collapsible/resizable sections; borders/backgrounds/focus remain legible in
      light, dark, and high-contrast themes.
- [x] `npm run compile`, `lint`, and `build` all pass; existing screens keep working.

## Risks / Notes
- **Multi-panel = the riskiest item.** Per-panel sessions must not leak ephemeral consumer groups
  or producers; ensure `onDidDispose` stops each panel's session. Preserve the reconnect-storm fix
  per panel (status handler pushes snapshot only).
- Keep i18n dependency-light; prefer `vscode.l10n` on the host over adding a heavy framework.
- Logo must remain crisp/monochrome-capable for the Activity Bar; provide both `currentColor` SVG
  and full-color PNG.
- Some of this overlaps with Phase 8 (accessibility, iconography). Doing it now reduces Phase 6/7
  rework; Phase 8 then only does final release polish.

## Suggested Execution Order
1. Scroll fix (small, unblocks daily use).
2. i18n scaffolding (do before adding Phase 6 strings).
3. Semantic-token/theme hardening + form sections.
4. Brand logo + Marketplace icon.
5. Multi-panel architecture (largest; land last with focused testing).
