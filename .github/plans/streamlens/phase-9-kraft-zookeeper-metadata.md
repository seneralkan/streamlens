# Phase 9 — KRaft/ZooKeeper Metadata Viewer

**Goal:** Finish the cluster-metadata half of Phase 7: detect whether a cluster runs in KRaft or
ZooKeeper mode and show its control plane — KRaft quorum (leader, voters, observers, lag),
controller and broker roles, fenced brokers and finalized feature versions — read-only.

**Dependencies:** Phase 1 (cluster connections), Phase 7 (ACL viewer shipped; this closes its open
acceptance criterion "Controller/quorum information is shown for KRaft clusters").

**Unlocks:** Phase 10's `describe_cluster_metadata` agent tool reuses this phase's service.

**Status:** ✅ Implemented (unreleased). `src/kafka/metadataService.ts` + `ClusterMetadataView`, command
`streamlens.openClusterMetadata`, compose profiles `kraft-quorum` and `zookeeper`.

### Spike findings (2026-12-07)

Run against the three compose stacks with an internal KafkaJS `Cluster`:

- The header/tagged-field approach works. `ApiVersions` v3 (response header v0) and `DescribeQuorum`
  v0–v2 (response header v1) decode correctly. KafkaJS's own `readTaggedFields` treats the tag size
  as compact (N+1) and drifts by one byte when tags are present, so the module has its own reader.
- **The controller badge bug is real.** On `kraft-quorum` the Metadata API returned `controllerId: 4`
  (a broker) while the quorum leader was controller 3.
- KRaft brokers do not advertise API keys 4–7 and do advertise `DescribeQuorum` (v2 on Kafka 3.9).
  ZooKeeper brokers (cp-kafka 7.7.1) advertise 4–7, not 55, and close the connection if
  `DescribeQuorum` is sent anyway. It is therefore only sent when advertised.
- ZooKeeper mode has no finalized `metadata.version`; KRaft 3.9 reports `metadata.version` 21.
- The internal cluster is created through the `Kafka` instance's private `createCluster` symbol, so
  SSL/SASL config is reused without touching `kafkaClientFactory`.

### Deviations from the task list

- One module (`src/kafka/metadataService.ts`) instead of `src/kafka/protocol/*`: two requests did
  not justify four files. It still imports nothing from `vscode`.
- One short-lived raw connection per call instead of a pooled client owned by `ClusterManager`.
- **Skipped:** `DescribeCluster` / fenced brokers (Kafka 4.0+ only) and the
  `streamlens.metadata.refreshIntervalSeconds` auto-refresh setting (manual refresh only). Add them
  when a user asks.
- The command is `streamlens.openClusterMetadata` (matches `openAcls`). It accepts tree items;
  plain cluster-id arguments are left to Phase 10.

## Why this needs its own phase

KafkaJS 2.2.4 (our only Kafka client) has no admin API for any of this. `admin.describeCluster()`
uses the classic Metadata API, which returns brokers, a cluster id and a `controllerId`. That is
everything StreamLens shows today ([src/clusterController.ts](../../../src/clusterController.ts#L138-L144),
[shared/cluster.ts](../../../shared/cluster.ts)). Two consequences:

1. **No quorum data.** KRaft quorum state lives behind the `DescribeQuorum` API (KIP-595/KIP-836,
   `Admin#describeMetadataQuorum` in the Java client). Finalized feature versions
   (`metadata.version`, `kraft.version`, …) live in the `ApiVersions` v3+ response (KIP-584).
   Fenced brokers live in `DescribeCluster` (KIP-700; fenced brokers added by KIP-1073 in Kafka 4.0).
   KafkaJS implements none of these.
2. **The current "controller" badge is likely wrong on KRaft.** KRaft brokers cannot hand clients
   the real controller (controllers are not reachable on broker listeners). The Metadata response's
   `controllerId` is reported to be a random alive broker for compatibility. The tree's
   `· controller` star ([src/views/clustersTreeProvider.ts](../../../src/views/clustersTreeProvider.ts#L92-L96))
   and the overview's "Controller #N" ([webview-ui/src/components/ClusterOverviewView.tsx](../../../webview-ui/src/components/ClusterOverviewView.tsx#L87-L89),
   [L147](../../../webview-ui/src/components/ClusterOverviewView.tsx#L147)) may therefore point at an
   arbitrary broker. **Verify in the spike** against a multi-node cluster. The single-node
   docker-compose stack runs combined `broker,controller` on node 1, which hides the problem.

## Technical approach: custom protocol requests on top of KafkaJS

KafkaJS already contains the building blocks we need:

- Its request header is v1 (`apiKey, apiVersion, correlationId, clientId`;
  `node_modules/kafkajs/src/protocol/request.js`). For *flexible* APIs it fakes header v2 by
  starting the request body with an empty tagged-field buffer. `AlterPartitionReassignments` v0
  does exactly this (`.writeUVarIntBytes()` as the first write in
  `node_modules/kafkajs/src/protocol/requests/alterPartitionReassignments/v0/request.js`).
- `Encoder`/`Decoder` already support compact strings/arrays (`writeUVarIntString`,
  `writeUVarIntArray`, `readUVarIntArray`) and `readTaggedFields()`.

So `DescribeQuorum` (API key 55), `DescribeCluster` (60) and `ApiVersions` v3 (18) can be written as
three small request/response modules in the KafkaJS style, following `alterPartitionReassignments`.

**Sending them** is the hard part. The admin client keeps its `Cluster`/`Broker` objects in a
closure, so there is no public hook. Options, in order of preference:

| Option | How | Trade-off |
|---|---|---|
| A. Internal `Cluster` instance | `require("kafkajs/src/cluster")`, built with the same broker/SSL/SASL config `kafkaClientFactory` already produces; `findBroker` / `findControllerBroker`, then `broker.connectionPool.send({ request, response })` | Private API. KafkaJS has been unmaintained since 2023 (frozen at 2.2.4), so churn risk is low. Pin the exact version and cover with e2e tests. Reuses SASL/SSL for free. |
| B. Own minimal protocol client | Raw TCP/TLS + SASL handshake + the three requests | No private API, but re-implements SASL PLAIN/SCRAM. Too much surface for a read-only viewer. |
| C. Switch client library | e.g. `@confluentinc/kafka-javascript` | Native dependency (librdkafka) breaks the "pure JS, easy distribution" decision in the README. Admin coverage of these APIs is unverified. Out of scope. |

**Decision: A**, isolated behind `src/kafka/protocol/` so that a later client migration only
touches one module. The connection is created lazily and only when the metadata view is opened,
then closed with the cluster.

### Mode detection

Mode detection uses evidence and never guesses silently. `mode` is
`"kraft" | "zookeeper" | "unknown"`, plus a list of the evidence used:

1. `DescribeQuorum` succeeds → **KRaft**. Brokers forward it to the active controller
   (Kafka 3.3+, KIP-836).
2. `ApiVersions` advertises ZooKeeper-only inter-broker APIs (`LeaderAndIsr` 4, `StopReplica` 5,
   `UpdateMetadata` 6, `ControlledShutdown` 7) → **ZooKeeper**. KRaft brokers do not expose
   these. *Verify in the spike on both stacks.*
3. A finalized `metadata.version` feature in `ApiVersions` v3+ → **KRaft** (or ZK→KRaft migration;
   see Risks).
4. `CLUSTER_AUTHORIZATION_FAILED` on `DescribeQuorum` without other evidence → **unknown**, with a
   "missing DESCRIBE on CLUSTER" hint (the same wording style as the ACL viewer's no-permission
   state).

## Scope

- **Mode badge:** KRaft / ZooKeeper / unknown on the cluster overview and the tree, with a tooltip
  listing the evidence.
- **KRaft quorum panel** (from `DescribeQuorum`):
  - leader id, leader epoch, high watermark;
  - voters and observers, each with log end offset, **lag = high watermark − log end offset**,
    last fetch and last caught-up time (relative, e.g. "2 s ago"), and a red/amber state when lag
    or staleness exceeds a threshold;
  - controller endpoints (host:port) when the broker returns `DescribeQuorum` v2 node data
    (Kafka 3.9+, KIP-853), otherwise "not exposed".
- **Node roles:** every node classified as *broker*, *controller* or *combined*. A voter whose id
  is also a broker is combined, a voter that is not a broker is a dedicated controller, and an
  observer is a broker.
- **Fenced brokers** (from `DescribeCluster` v2 with fenced brokers included, Kafka 4.0+), shown as
  a "fenced" state. Hidden when unsupported.
- **Finalized features** (from `ApiVersions` v3+): `metadata.version`, `kraft.version`,
  `group.version`, `transaction.version`, … with supported min/max. Read-only table.
- **Controller badge fix:** on KRaft, stop deriving "controller" from Metadata `controllerId`. Show
  the quorum leader instead, and mark it on the broker row only when that node is combined.
- **ZooKeeper mode:** badge, the Metadata-API controller (accurate in ZK mode), brokers, cluster
  id, plus an info banner: ZooKeeper mode was removed in Kafka 4.0 and the cluster should plan its
  KRaft migration. **No direct ZooKeeper connection** — see Out of scope.
- **Refresh:** manual refresh button plus optional auto-refresh (setting
  `streamlens.metadata.refreshIntervalSeconds`, default off). This follows the "introduce
  pagination/polling deliberately" principle.

### Out of scope

- Connecting to ZooKeeper directly (`zookeeper.connect`, znode browsing). It is rarely reachable
  from developer machines, needs its own auth (SASL/Digest, mTLS) and a new dependency, and the
  mode is gone in Kafka 4.0. Revisit only on concrete user demand.
- Any write to the quorum (add/remove voter, KIP-853) or feature upgrades. This viewer is read-only.
- Connecting to controller listeners directly (`bootstrap.controllers`, KIP-919).

## Tasks and files

| # | Task | Files |
|---|---|---|
| 1 | **Spike (time-boxed):** send `ApiVersions` v3 and `DescribeQuorum` v0 through an internal KafkaJS `Cluster` against the existing single-node stack. Confirm the header/tagged-field approach. Record which `controllerId` the Metadata API returns on a 3-controller + 2-broker stack. | throwaway script; findings appended to this file |
| 2 | Protocol modules in KafkaJS request style: `apiVersions` (v3, request header v2 / response header v0), `describeQuorum` (v0–v2), `describeCluster` (v0–v2). Each exports `{ request, response }` and negotiates the highest mutually supported version from the broker's `ApiVersions`. | new `src/kafka/protocol/{apiVersions,describeQuorum,describeCluster,rawClient}.ts` |
| 3 | `rawClient.ts`: builds the internal `Cluster` from the same config as `kafkaClientFactory`, with lazy connect, `send(request)` and `disconnect()`. Lifecycle is owned by `ClusterManager` (connect on first use, close on `disconnect`). | `src/kafka/kafkaClientFactory.ts`, [src/kafka/clusterManager.ts](../../../src/kafka/clusterManager.ts) |
| 4 | `metadataService.ts`: `describeClusterMetadata(admin, raw)` → `ClusterMetadata`. Runs the three calls in parallel with per-call error capture (one failure never blanks the panel), mode detection, role classification and lag computation. No `vscode` import (keeps Phase 10's headless core possible). | new `src/kafka/metadataService.ts` |
| 5 | Shared types: `ClusterMode`, `QuorumNode`, `QuorumInfo`, `FinalizedFeature`, `NodeRole`, `ClusterMetadata` (with `warnings[]` and `fetchedAt`). | [shared/cluster.ts](../../../shared/cluster.ts) |
| 6 | Controller + messaging: `BrokerController.metadata(clusterId)`; new route `{ view: "clusterMetadata"; clusterId }`; `requestMetadata` / `metadata` messages; panel handler. | [src/brokerController.ts](../../../src/brokerController.ts), [shared/messaging.ts](../../../shared/messaging.ts#L48-L59), `src/panels/streamLensPanel.ts` |
| 7 | Webview `ClusterMetadataView.tsx`: mode badge + evidence, quorum table (voters/observers, lag, staleness), node roles, features table, ZooKeeper banner, permission and not-supported empty states. Reuses the existing table/empty-state components from the ACL and broker views. | new `webview-ui/src/components/ClusterMetadataView.tsx` + `.test.tsx` |
| 8 | Entry points: "Metadata" node under each connected cluster in the tree, a link from the cluster overview, and command `streamlens.viewClusterMetadata` (ID-accepting, as Phase 10 requires). | [src/views/clustersTreeProvider.ts](../../../src/views/clustersTreeProvider.ts), [src/extension.ts](../../../src/extension.ts), [package.json](../../../package.json) |
| 9 | Controller badge fix in tree + overview (KRaft: quorum leader, combined nodes only). | [src/views/clustersTreeProvider.ts](../../../src/views/clustersTreeProvider.ts#L92-L96), [webview-ui/src/components/ClusterOverviewView.tsx](../../../webview-ui/src/components/ClusterOverviewView.tsx#L87-L89) |
| 10 | i18n: host strings via `l10n` (+ `l10n/bundle.l10n.tr.json`), webview strings in the en/tr JSON files. | `l10n/`, `webview-ui/src/i18n/` |
| 11 | Test stacks: keep the default single-node service. Add compose **profiles**: `kraft-quorum` (3 dedicated controllers + 2 brokers on a Kafka ≥ 3.9 image, so `DescribeQuorum` v2 node endpoints are exercised) and `zookeeper` (cp-zookeeper + cp-kafka 7.7.1 in ZK mode). | [docker-compose.yml](../../../docker-compose.yml) |
| 12 | Tests: unit tests for decoders (fixture byte buffers), mode detection and role/lag logic. e2e `metadataService.e2e.test.ts` per profile. Webview component test. | `test/`, `webview-ui/src/components/` |
| 13 | Docs: README feature list, Phase 7 checkbox, plan README "Covered Features" row. | `README.md`, [phase-7-acl-metadata.md](phase-7-acl-metadata.md), [README.md](README.md) |

## Deliverables

- Cluster Metadata panel (mode, quorum, node roles, features) reachable from the tree and the overview.
- Correct controller indication on KRaft clusters.
- Graceful ZooKeeper-mode and no-permission states.
- `docker-compose` profiles and e2e tests for single-node KRaft, multi-node KRaft and ZooKeeper.

## Acceptance Criteria

- [x] Mode is detected correctly on all three compose stacks, and the evidence is shown in the tooltip.
- [x] On `kraft-quorum`, the panel shows 3 voters and 2 observers with their roles, and the leader
      matches `kafka-metadata-quorum --bootstrap-server … describe --status`.
- [x] Stopping one controller container shows it as lagging/stale within one refresh, and the panel
      still renders.
- [x] The tree and overview no longer label an arbitrary broker as controller on multi-node KRaft.
- [ ] Without DESCRIBE on CLUSTER, the panel shows a clear permission message instead of an error
      (mirrors the ACL viewer behavior), and the rest of the overview still works. *(Handled for
      error code 31, not yet verified against a cluster with a restricted principal.)*
- [x] On the ZooKeeper stack, the mode badge, controller and migration banner are shown, and no
      KRaft-only request breaks the panel.
- [x] `metadataService.ts` imports nothing from `vscode`.
- [x] en and tr strings complete; existing unit + e2e suites stay green.

## Risks / Notes

- **Private KafkaJS internals.** The `kafkajs/src/cluster` and `connectionPool.send` paths are not
  public. Mitigations: pin `kafkajs` to the exact version, keep all use in `rawClient.ts`, and let
  the e2e tests fail loudly if a dependency bump changes them.
- **Protocol details to confirm in the spike.** These claims are unverified until the spike runs:
  - response header handling for flexible responses (`ApiVersions` always uses response header v0);
  - whether brokers advertise ZK-only API keys in ZK mode;
  - the KRaft `controllerId` behavior;
  - `DescribeCluster` v2 fenced-broker support on the chosen image.
- **Managed services** (Confluent Cloud, MSK, Aiven …) may deny `DescribeQuorum` or hide controller
  nodes. Treat every field as optional and show "not exposed by this cluster" rather than an error.
- **ZK→KRaft migration clusters** can show mixed evidence (ZK-only APIs plus a finalized
  `metadata.version`). Show mode `unknown` with both pieces of evidence instead of picking one.
  Proper migration-state display is a follow-up.
- **Load:** `DescribeQuorum` is cheap but goes to the active controller. Keep auto-refresh off by
  default and clamp the minimum interval (e.g. 5 s).
