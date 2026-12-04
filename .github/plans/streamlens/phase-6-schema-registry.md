# Phase 6 — Schema Registry

**Goal:** Integrate with Confluent Schema Registry; browse/validate schemas, show a
topic's schema on the Topic Detail page, and connect schema-aware ser-de.

**Dependency:** Phase 4 (serialization/consumer), Phase 5.5 (UI primitives).

## Scope
- **Schema Registry client** (`src/kafka/schemaRegistryClient.ts`):
  - Base URL (from `ClusterConnection.schemaRegistryUrl`) + optional Basic auth
    (from `ClusterSecrets.schemaRegistryAuth`, `user:pass`). Uses Node global `fetch`.
  - Endpoints: `GET /subjects`, `GET /subjects/{s}/versions`,
    `GET /subjects/{s}/versions/{v}` (and `/latest`), `GET /schemas/ids/{id}`,
    `GET /config` + `GET /config/{subject}` (compatibility level),
    `POST /compatibility/subjects/{s}/versions/{v}` (compatibility check).
  - `Accept: application/vnd.schemaregistry.v1+json`. Schema-id -> schema cache.
- **Schema Registry controller** (`src/schemaRegistryController.ts`): resolves the client
  from a cluster's connection + secrets (via `ConnectionStore`); methods `listSubjects`,
  `subjectDetail(subject)`, `topicSchemas(topic)`, `checkCompatibility`.
- **Schema browsing UI**: a "Schema Registry" tree category under a cluster - shown **only
  when `schemaRegistryUrl` is configured**. Subjects -> versions; a schema detail screen
  (webview route `schemaDetail`) showing type (Avro/Protobuf/JSON), formatted schema,
  version selector, compatibility level, and references.
- **Topic Detail schema section** *(explicit user request)*: on the Topic Detail page,
  add a **"Schema"** section that resolves the topic's subjects via Confluent
  `TopicNameStrategy` (`<topic>-key`, `<topic>-value`), shows each subject's latest
  version (type + id + formatted schema), with a link to open the full schema detail.
  Loaded lazily via a dedicated `requestTopicSchema` message so topic detail stays fast.
  When no registry is configured, the section shows a subtle "not configured" hint;
  when configured but no subject exists, shows "no schema registered for this topic".
- **Schema-aware ser-de**: decode the Confluent wire format (magic byte `0x00` + 4-byte
  big-endian schema id). Add a **"Schema Registry (auto)"** deserializer for the consumer
  that reads the schema id from the payload, fetches the schema from the registry (cached),
  and decodes Avro (and Protobuf where feasible). The existing Avro path already strips the
  5-byte header; wire this to registry-fetched schemas. Producer schema-id framing is a
  stretch goal.

## Deliverables
- Schema Registry client + controller; subject/version browse panel.
- Topic Detail "Schema" section resolving `<topic>-key`/`-value` subjects.
- Consumer "Schema Registry (auto)" deserializer that decodes Confluent-framed Avro by id.

## Acceptance Criteria
- [x] With a registry configured, the tree lists subjects and the panel shows versions.
- [x] Avro/Protobuf/JSON schemas display correctly (formatted), with compatibility level.
- [x] Topic Detail shows the topic's key/value schema (or a graceful empty/not-configured state).
- [x] Confluent wire-format Avro messages are auto-decoded by schema id in the consumer.
- [x] Compatibility check returns the expected result.
- [x] All Schema Registry UI is hidden/graceful when `schemaRegistryUrl` is unset.

## Testing (no local registry available)
- The user has **no Schema Registry running locally** - only a Confluent Kafka broker
  (`confluentinc/cp-kafka:7.6.0` on `localhost:9093`). For validation, **self-host**
  `confluentinc/cp-schema-registry` in Docker pointed at a disposable test broker (or the
  existing broker), register sample Avro/JSON schemas + a `<topic>-value` subject, and
  verify browse / topic-schema / auto-decode. Tear the registry container down afterwards.
- The feature must degrade gracefully with **no registry configured** (the common case for
  this user): no tree category, topic-detail schema section shows a "not configured" hint,
  and consumer auto-decode falls back to raw/other deserializers.

## Risks / Notes
- Distinguish Confluent wire format (magic 0 + id) from plain Avro/Protobuf before decoding.
- Cache schemas by id to avoid repeated registry calls (per-session cache in the client).
- Registry may be slow/unreachable - all calls time-bounded; topic-schema load is async and
  never blocks topic detail rendering.
- Subject naming strategies other than `TopicNameStrategy` (e.g. `RecordNameStrategy`) exist;
  Phase 6 targets `TopicNameStrategy` and notes the limitation.
