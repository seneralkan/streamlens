# StreamLens

> Open source Kafka UI for VS Code — manage your clusters, topics, consumer
> groups, and messages directly from VS Code without setting up a Docker image
> or opening another IDE.

StreamLens brings a comprehensive Kafka management experience natively to VS Code:
a TreeView for quick navigation in the Activity Bar and modern React-based webview
panels for rich details and message operations.

## Features (Roadmap)

- **Cluster Management** — Multi-cluster connections, broker list, and cluster health
- **Topic Browser** — Topic list, partition details, and config viewing/editing
- **Consumer Groups** — Offset tracking, lag monitoring, reset offset
- **Message Producer** — Send messages with key/value/headers and schema support
- **Message Consumer** — Real-time consume, seek by offset/timestamp, and filtering
- **Schema Registry** — Browse/validate Avro/Protobuf/JSON schemas
- **ACL Viewer** — Permission list
- **Serialization** — Avro, Protobuf, JSON, String, binary deserializer
- **ZooKeeper/KRaft** — Metadata viewing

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

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) and
[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## License

[MIT](LICENSE)
