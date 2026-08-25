# Phase 6 — Schema Registry

**Goal:** Integrate with Confluent Schema Registry; browse/validate schemas and connect ser-de.

**Dependency:** Phase 4

## Scope
- **Schema Registry client** (`src/schema-registry/`):
  - Registry URL + auth (basic/bearer) configuration; connect to the cluster.
  - Subject list, version list, and schema retrieval.
- **Schema viewing**: Avro / Protobuf / JSON Schema; formatted display and references.
- **Validate & compatibility**: schema validation, compatibility level checks, and new
  version preview.
- **Ser-de integration**: decode Confluent wire format (magic byte + schema id);
  connect with the Phase 4 consumer and Phase 5 producer.

## Deliverables
- Schema Registry TreeView/panel; subject/version navigation.
- Automatic ser-de by the consumer/producer using registry schemas.

## Acceptance Criteria
- [ ] Connect to the registry and list subjects/versions.
- [ ] Avro/Protobuf/JSON schemas are displayed correctly.
- [ ] Confluent wire format messages are automatically decoded by schema id.
- [ ] Compatibility check returns the expected result.

## Risks / Notes
- Correctly distinguish Confluent wire format from plain Avro/Protobuf.
- Cache schemas by schema id to avoid repeated registry queries.
