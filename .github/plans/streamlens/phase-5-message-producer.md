# Phase 5 — Message Producer

**Goal:** Produce messages with key/value/headers and support schema-aware produce.

**Dependency:** Phase 4

## Scope
- **Message production form** (webview): key, value, headers; target topic and partition selection.
- **Serializer selection**: String/JSON/binary/Avro/Protobuf (uses the Phase 4 layer).
- **Schema-aware produce**: integrate with Phase 6; subject/version selection and validation.
- **Productivity**: recent message history, message templates, resend.
- **Bulk sending**: produce N times / from a file; results report.
- **Validation & error feedback**: pre-send validation, ack/error display.

## Deliverables
- End-to-end produce flow with header and key support.
- Quick resend using templates/history.

## Acceptance Criteria
- [x] A message produced with key/value/headers appears in the selected topic and consumer.
- [x] Produce with an Avro/Protobuf schema rejects payloads that do not match the schema.
- [x] Sending to a specific partition works.
- [x] The send result (ack/offset or error) is clearly shown to the user.

## Risks / Notes
- Schema-aware produce works with local schemas only until Phase 6 is complete.
- Validation is required to protect against user errors in binary/hex input.
