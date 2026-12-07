# StreamLens

<p align="center">
  <img src="resources/icon.png" width="96" alt="StreamLens logo" />
</p>

> Open source Kafka UI for VS Code — manage your clusters, topics, consumer
> groups, and messages directly from VS Code without setting up a Docker image
> or opening another IDE.

StreamLens brings a comprehensive Kafka management experience natively to VS Code:
a TreeView for quick navigation in the Activity Bar and modern React-based webview
panels for rich details and message operations.

<p align="center">
  <a href="https://buymeacoffee.com/seneralkan">
    <img src="https://img.shields.io/badge/Buy%20Me%20a%20Coffee-support-FFDD00?logo=buymeacoffee&logoColor=black" alt="Buy Me a Coffee" />
  </a>
</p>

## See it in action

**Add and connect a cluster** — brokers, Schema Registry and the topic tree in seconds.

<p align="center"><img src="resources/demo/connect.gif" width="100%" alt="Adding a Kafka cluster in StreamLens and browsing its topics" /></p>

**Consume messages** — JSON and Avro (decoded via Schema Registry), live, with per-column filters.

<p align="center"><img src="resources/demo/consume.gif" width="100%" alt="Consuming JSON orders and Avro payments in StreamLens" /></p>

**Consumer group lag & offset reset** — per-partition lag bars and a preview before any reset is applied.

<p align="center"><img src="resources/demo/groups.gif" width="100%" alt="Inspecting consumer group lag and previewing an offset reset" /></p>

**Produce messages** — key, value and headers with serializer choice, results listed with partition and offset.

<p align="center"><img src="resources/demo/produce.gif" width="100%" alt="Producing JSON messages to a topic with StreamLens" /></p>

## How it works

StreamLens runs entirely inside VS Code — no Docker image or separate IDE needed.

1. **Add a cluster** — open the StreamLens view in the Activity Bar and add a
   connection (bootstrap brokers + optional SASL/SSL). Credentials are stored in
   VS Code `SecretStorage`, never in your settings or workspace.
2. **Connect** — StreamLens connects with KafkaJS and shows cluster health,
   brokers and the controller in the **Cluster Overview** panel.
3. **Browse the tree** — the Activity Bar TreeView lists Topics, Consumer Groups,
   Brokers and Schema Registry subjects. Hover a topic for inline **Consume**
   and **Produce** actions; right-click any item for the full context menu.
4. **Operate** — every topic, consumer, producer, consumer group and schema
   registry opens in its own editor tab (with its own icon, in the editor group
   you are working in), styled like the rest of VS Code: browse topic
   partitions/configs, produce messages (with schema support), consume in real
   time with offset/timestamp seeking, per-column filters and a resizable
   record detail pane, and inspect/validate schemas.
5. **Inspect security & brokers** — open **ACLs** from a connected cluster to
   filter bindings by principal, resource, operation and permission; click a
   broker to see its configuration and where each value comes from. Open
   **Metadata** to see whether the cluster runs KRaft or ZooKeeper, the KRaft
   quorum (leader, voters, observers, lag) and finalized feature versions.
6. **Monitor & fix** — track consumer group lag per partition (owner, committed,
   end, lag and an inline lag bar), then reset offsets (earliest/latest/timestamp/
   specific) with a preview and post-reset verification.

Everything auto-refreshes on an interval (configurable) so new topics, groups
and schemas surface without manual reloads.

## Features (Roadmap)

- **Cluster Management** — Multi-cluster connections, broker list, and cluster health
- **Topic Browser** — Topic list, partition details, and config viewing/editing
- **Consumer Groups** — Offset tracking, lag monitoring, reset offset
- **Message Producer** — Send messages with key/value/headers and schema support
- **Message Consumer** — Real-time consume, seek by offset/timestamp, and filtering
- **Schema Registry** — Browse/validate Avro/Protobuf/JSON schemas
- **ACL Viewer** — Filterable, read-only list of ACL bindings
- **Broker Config** — Per-broker configuration (static, dynamic, default)
- **Serialization** — Avro, Protobuf, JSON, String, binary deserializer
- **KRaft/ZooKeeper Metadata** — Mode detection, KRaft quorum (leader, voters, observers, lag), node roles and finalized features
- **Agent tools (MCP)** — Kafka tools for coding agents (Copilot, Claude, Cursor) with per-cluster access tiers, plus `verify_flow` and a `streamlens verify` CLI to check Kafka code end to end

## Agent tools (MCP)

StreamLens registers an MCP server named **StreamLens** with the editor (VS Code 1.101+, Cursor). Agents can then inspect the clusters you have **connected** in StreamLens. Credentials stay in the extension: the server process only relays calls to it over a private, token-protected local socket.

### Access per cluster

Each cluster has two settings in its form: **Environment** (`local`, `dev`, `stage`, `prod`) and **Agent access** (`off`, `read`, `sandbox`).

| Environment | Default agent access | Highest allowed |
|---|---|---|
| not set, `stage` | read | sandbox |
| `local`, `dev` | sandbox | sandbox |
| `prod` | read | **read** |

What the sandbox tier allows depends on the environment:
- On `local` clusters, the agent can produce and create topics anywhere.
- Everywhere else, it can only use topics that start with `agent.` or `sandbox.`. Change the prefixes with `streamlens.agent.sandboxPrefixes`.

No tier can delete, reset offsets or register schemas.

### Tools

| Tool | Tier | What it does |
|---|---|---|
| `list_clusters` | read | Saved clusters with their environment, agent access and connection status |
| `list_topics`, `describe_topic` | read | Topics; partitions with leader, ISR and offsets; configs |
| `sample_messages` | read | Up to 100 decoded messages. Sensitive JSON keys are redacted and long fields are truncated |
| `list_consumer_groups`, `describe_consumer_group` | read | Group state, members, per-partition lag |
| `list_schema_subjects`, `get_schema`, `check_schema_compatibility` | read | Schema Registry reads. The compatibility check changes nothing |
| `list_acls`, `describe_broker`, `describe_cluster_metadata` | read | ACL bindings, broker configs, KRaft/ZooKeeper control plane |
| `produce_test_message` | sandbox | One record, tagged with a `streamlens-correlation-id` header |
| `create_sandbox_topic` | sandbox | A test topic that keeps records for 1 hour |
| `verify_flow` | sandbox | Produces a fixture, then checks downstream topics, DLQs and the consumer group commit. Returns pass/fail per step |

### Verifying Kafka code

`verify_flow` runs four steps:
1. Records the end offset of each topic it will check.
2. Produces the fixture.
3. Waits for the expected records and for the consumer group to commit past the fixture.
4. Checks that no DLQ grew.

`{{correlationId}}` in the fixture and in the expected output links the two:

```json
{
  "cluster": { "brokers": ["localhost:9092"] },
  "input": { "topic": "orders", "value": { "id": "{{correlationId}}", "total": 21 } },
  "expect": [{ "topic": "orders-enriched", "match": { "id": "{{correlationId}}", "total": 42 } }],
  "expectEmpty": ["orders-dlq"],
  "group": "orders-worker",
  "timeoutMs": 10000
}
```

The same spec runs headless with the CLI (`node dist/cli.js` from a build; npm and Homebrew packages come in Phase 10.3):

```bash
streamlens verify --spec .streamlens/verify.json   # 0 pass · 2 fail · 1 error
```

The spec file adds a `cluster` block to the `verify_flow` arguments. SASL and Schema Registry secrets come from the `STREAMLENS_SASL_PASSWORD` and `STREAMLENS_SCHEMA_REGISTRY_AUTH` environment variables.

Exit code 2 is what a Claude Code Stop hook needs to send the agent back to work. The failure report goes to stderr, so the agent sees it:

```json
{ "hooks": { "Stop": [{ "hooks": [{ "type": "command", "command": "streamlens verify --spec .streamlens/verify.json" }] }] } }
```

In CI, start Kafka and the service, then run the same command:

```yaml
- run: docker compose up -d --wait
- run: npm start &
- run: streamlens verify --spec .streamlens/verify.json
```

### Settings, skills, audit

**Settings**
- `streamlens.agent.enabled` turns the server off.
- `streamlens.agent.redactKeys` lists the JSON keys to mask.
- `streamlens.agent.sandboxPrefixes` sets the topic prefixes the sandbox tier may write to.

**Skills** (VS Code 1.109+)
- `kafka-verify-flow`
- `kafka-lag-diagnosis`
- `kafka-access-debug`

**Audit log:** every tool call is written to the *StreamLens Agent* output channel.

See [.github/plans/streamlens/](.github/plans/streamlens/README.md) for the phased roadmap.

## Architecture

| Layer | Location | Responsibility |
|--------|-------|------------|
| Extension host | `src/` | VS Code API, commands, TreeView, Kafka service layer |
| Shared types | `shared/` | Host ↔ webview message and model contracts |
| Webview UI | `webview-ui/` | React + Tailwind, theme-aware interface |

- Kafka client: **KafkaJS** (pure JS, no native dependencies)
- Webview security: strict CSP + per-load nonce
- Credentials: VS Code `SecretStorage` only

## Development

Prerequisites: Node.js 18+ and VS Code 1.85+.

```bash
# Install dependencies (root + webview-ui)
npm run install:all

# Build the webview + extension host
npm run build

# Start the Extension Development Host with F5 in VS Code
```

Then, in the new window, run the `Cmd/Ctrl+Shift+P` → **StreamLens: Open Panel** command
or click the StreamLens icon in the Activity Bar.

### Useful commands

| Command | Description |
|-------|----------|
| `npm run build` | Builds the webview and extension host |
| `npm run watch` | Builds the extension host in watch mode |
| `npm run lint` | Runs ESLint |
| `npm run format` | Formats with Prettier |
| `npm test` / `npm run test:e2e` | Runs the `src/` integration tests (needs the Docker stack, see below) |
| `npm run test:webview` | Runs the webview UI component tests (jsdom) |

## Testing

The webview component tests run in jsdom and need no services:

```bash
npm run test:webview
```

The `src/` integration (e2e) tests exercise the Kafka + Schema Registry service
layer against real containers. Bring up the bundled stack first:

```bash
docker compose up -d      # Kafka on localhost:9092, Schema Registry on :8081
npm run test:e2e          # run the integration tests
docker compose down -v    # stop and wipe state
```

## Releasing

Releases are automated by [`.github/workflows/release.yaml`](.github/workflows/release.yaml).
Pushing a version tag builds, packages and publishes the extension to the VS Code
Marketplace and Open VSX, and creates a GitHub Release with the `.vsix` attached.

One-time setup (repository **Settings → Secrets and variables → Actions**):

- **VS Code Marketplace** — no secret needed. Publishing uses OIDC trusted
  publishing: on the `streamlens` publisher at
  <https://marketplace.visualstudio.com/manage>, a **Trusted Publishing** policy
  allows `seneralkan/streamlens` → `release.yaml` to publish.
- **Open VSX** (used by Cursor, Windsurf, VSCodium) — also OIDC trusted
  publishing, but Open VSX only allows it once the extension has a published
  version. For the very first release, add an `OVSX_PAT` secret (token from
  <https://open-vsx.org>, `streamlens` namespace, signed Publisher Agreement).
  Afterwards register `seneralkan/streamlens` → `release.yaml` under
  **Settings → Trusted Publishers** and delete the secret.

To cut a release, bump the version and push a matching tag:

```bash
npm version patch        # updates package.json and creates a vX.Y.Z commit + tag
git push --follow-tags
```

The workflow fails fast if the tag (e.g. `v0.1.0`) does not match the
`version` field in `package.json`.

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) and
[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## Support

If StreamLens saves you a Docker image or an IDE switch, consider supporting the
project: [☕ Buy Me a Coffee](https://buymeacoffee.com/seneralkan).

## License

[MIT](LICENSE)
