# Phase 2 — Topic Browser

**Goal:** Topic lists, partition details, and config viewing/editing.

**Dependency:** Phase 1

## Scope
- **Topic list**: topic nodes under the TreeView; search/filter, lazy loading, and
  hiding/showing internal topics.
- **Partition details**: leader, replicas, ISR, begin/end offset, message count, and size.
- **Config viewing/editing**: topic-level configs (retention, cleanup.policy, …);
  safe updates with diff/confirmation.
- **Topic lifecycle**: create topic (partition/replica/config), delete topic (with confirmation).
- **Topic details webview panel**: partition table + config editor + summary metrics.

## Deliverables
- Topics are listed and searchable in the tree.
- The topic details panel shows partition and config information; config editing works.
- Create/delete topic flows work end to end.

## Acceptance Criteria
- [x] The topic list loads efficiently on large clusters (hundreds of topics).
- [x] Partition details (leader/ISR/offset) are displayed correctly.
- [x] Config edits are saved and applied to the cluster.
- [x] Create/delete topic works with validation and error handling.

## Risks / Notes
- UI virtualization may be needed with a high topic count (at minimum, pagination before Phase 8).
- Config editing can be destructive → clear confirmation and diff display are required.
