# Phase 3 — Consumer Groups

**Goal:** Consumer group monitoring, lag monitoring, and offset reset.

**Dependency:** Phase 1

## Scope
- **Group list**: consumer groups in the TreeView + state (Stable/Empty/Rebalancing…).
- **Member/assignment view**: each member's client-id/host and partition assignments.
- **Offset tracking**: current offset and log-end offset per partition.
- **Lag monitoring**: lag per partition + total group lag; visual highlights.
- **Reset offset**: earliest / latest / timestamp / specific offset; dry-run preview + confirmation.
- **Consumer group details webview panel**: partition table + lag + reset controls.

## Deliverables
- Group list and state display.
- Lag table in the details panel; end-to-end reset offset flow (with confirmation).

## Acceptance Criteria
- [x] Groups and their states are listed correctly.
- [x] Lag is calculated and displayed correctly per partition.
- [x] Reset offset (4 modes) works with preview + confirmation and shows its impact.
- [x] An appropriate warning is shown when reset is attempted on an active group.

## Risks / Notes
- Offset reset is generally rejected for an active (member-present) group → show a clear message.
- Query log-end offset and committed offset separately for lag calculation.
