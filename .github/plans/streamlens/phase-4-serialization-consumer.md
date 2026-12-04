# Phase 4 — Serialization Framework & Message Consumer

**Goal:** Build the shared serialization/deserialization layer and enable real-time message
consumption. This layer is built early because it will be shared by the consumer, producer,
and schema registry.

**Dependency:** Phase 2

## Scope
- **Serialization layer** (`src/serialization/`):
  - Deserializers: String, JSON, binary/hex, Avro (`avsc`), Protobuf (`protobufjs`).
  - Independent serializer selection for key and value; header decoding.
  - Automatic type inference (best-effort) + manual override.
- **Message Consumer**:
  - Real-time consume (stream); start/stop/clear.
  - Seek by offset / timestamp; read from a specific partition.
  - Filtering: key/value/header predicates, text search, regex.
- **Message viewer webview**:
  - Virtualized list (high volume), columns (offset, partition, key, timestamp).
  - Message details/pretty-print panel (formatted JSON/Avro/Protobuf display).

## Deliverables
- Reusable ser-de layer + unit tests.
- A message viewer that consumes live data and supports seek/filter.

## Acceptance Criteria
- [x] String/JSON/binary/Avro/Protobuf messages are deserialized correctly.
- [x] Seek by offset and timestamp reads from the correct position.
- [x] Filtering (key/value/header) returns the expected results.
- [x] The UI remains responsive with 10k+ messages (virtualization).

## Risks / Notes
- Avro/Protobuf schema source: integrate with the Phase 6 schema registry; until then,
  support local schema files/manual schemas.
- Manage the connection lifecycle and memory usage of the continuous stream.
