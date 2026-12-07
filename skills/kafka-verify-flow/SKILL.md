---
name: kafka-verify-flow
description: Verify Kafka producer/consumer code you changed against a real cluster with the StreamLens verify_flow tool, instead of claiming it works. Use after editing code that produces to, consumes from, or transforms Kafka topics, or when asked to test a Kafka flow end to end.
---

# Verify a Kafka flow

`verify_flow` needs the **sandbox** tier. Call `list_clusters` and pick a cluster whose `agentAccess` is `sandbox`. That is normally a `local` or `dev` cluster. If none has it, tell the user and stop. Never ask the user to raise access on a prod cluster.

1. **Find the flow in the code:**
   - the input topic the service consumes
   - the output topic or topics it produces to
   - its DLQ, if it has one
   - its consumer group id

   The service has to be running against that cluster. If it is not, ask the user to start it.
2. **Build a fixture.** It is a realistic input value that exercises the change you made. Put `{{correlationId}}` in a field the service copies to its output, such as an id. That lets the check find your record among everything else on the topic.
3. **Call `verify_flow`:**
   - `input`: `{ topic, key?, value }`
   - `expect`: `[{ topic, match }]`. `match` is the subset of the output value you expect, including the correlation id field.
   - `expectEmpty`: the DLQ topics
   - `group`: the service's consumer group
   - `timeoutMs`: around 10000
4. **Read the steps:**
   - `expect … no new record`: the service did not produce. Check whether it is running, which topic it is subscribed to, and its logs.
   - `expect … other record(s) arrived`: compare `seen` with `match`. That difference is your bug.
   - `group … did not commit`: the consumer is stuck or crashed on the fixture.
   - `empty … new record(s)`: the fixture went to the DLQ. Use `sample_messages` on the DLQ to see why.
5. Fix the code and run the check again. Report the final verify output as evidence: steps, offsets and correlation id. Do not just say "it works".

Outside `local` clusters, the sandbox tier can only write to topics starting with `agent.` or `sandbox.` (setting `streamlens.agent.sandboxPrefixes`). On a dev cluster, point the service at a prefixed topic, or create one with `create_sandbox_topic`.

For a check that runs on every turn or in CI, write the same spec to `.streamlens/verify.json` with a `cluster` block and run `streamlens verify --spec .streamlens/verify.json`. It exits 0 on pass, 2 on failure and 1 on error.
