# Phase 1 — Cluster Management

**Goal:** Build the extension's core with multi-cluster connection management, a broker
list, and cluster health.

**Dependency:** Phase 0

## Scope
- **KafkaJS service layer** (`src/kafka/`):
  - Connection management, admin client lifecycle, and connection pooling.
  - Timeout / retry / health handling; connection error management.
- **Multi-cluster connections** (`src/connections/`):
  - Add / edit / delete cluster flows (webview form + commands).
  - Auth profiles: PLAINTEXT, SASL/PLAIN, SASL/SCRAM-256/512, SSL, mTLS.
  - Credentials in `SecretStorage`; config metadata in state.
- **Broker & health**:
  - Broker list, controller information, and API versions.
  - Cluster health indicators (connected/disconnected, controller present/absent).
- **TreeView** (`src/views/`): Clusters root → broker nodes; connection status icons,
  connect/disconnect context menus.
- **Cluster overview webview panel**: broker/version/uptime summary cards.

## Deliverables
- Clusters TreeView in the Activity Bar; end-to-end cluster creation flow.
- The cluster overview panel is populated with real broker data.

## Acceptance Criteria
- [ ] A new cluster can be added and saved with auth; credentials are in SecretStorage.
- [ ] TreeView correctly shows brokers and connection status.
- [ ] The overview panel shows controller and broker counts from real data.
- [ ] Connection errors are reported clearly to the user (no crash).

## Risks / Notes
- Handle SASL/SSL certificate paths and secrets carefully (do not write them to logs).
- Use a single connection manager (singleton/cluster) to reuse the KafkaJS admin client.
