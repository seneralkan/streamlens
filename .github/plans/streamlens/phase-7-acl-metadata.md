# Phase 7 — ACL Viewer & KRaft/ZooKeeper Metadata

**Goal:** List ACLs (permissions) and view cluster metadata (KRaft/ZooKeeper).

**Dependency:** Phase 1

## Scope
- **ACL Viewer**:
  - ACL list through the admin client (principal, resource type, pattern, operation,
    permission type).
  - Resource/principal/operation filters; read-only view.
- **Cluster metadata (KRaft/ZooKeeper)**:
  - Mode detection (KRaft or ZooKeeper).
  - KRaft: quorum/controller information and metadata summaries.
  - ZooKeeper: basic metadata view when connected.
  - Cluster-wide metadata: cluster id, controller, and broker roles.

## Deliverables
- ACL list panel (filterable).
- Cluster metadata panel (mode + controller/quorum information).

## Acceptance Criteria
- [x] ACLs are listed correctly and can be filtered.
- [ ] Controller/quorum information is shown for KRaft clusters. *(Moved to [Phase 9](phase-9-kraft-zookeeper-metadata.md).)*
- [x] A clear warning is shown for clusters without ACL permissions (no crash).

## Risks / Notes
- KafkaJS support for ACL/metadata may be limited; write additional queries through
  the admin protocol if necessary.
- Direct ZooKeeper access is disabled on most modern clusters; prioritize KRaft metadata.
