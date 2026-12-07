# StreamLens — Kafka UI for VS Code

> An open-source (MIT) Kafka management extension for VS Code with a next-generation
> UI/UX. Goal: manage Kafka clusters directly from VS Code without setting up a Docker
> image or needing JetBrains IDEs.

## Vision
An experience as comprehensive as JetBrains' Kafka plugin and as rich as web-based
Kafka UIs, but natively integrated into VS Code. Rich detail screens live in webviews,
while quick navigation is provided by the native TreeView.

## Approved Technical Decisions
| Topic | Decision | Rationale |
|------|-------|---------|
| Kafka client | **KafkaJS** | Pure JS, no native dependencies, easy distribution |
| Webview UI | **React + Tailwind** + VS Code theme token bridge | Flexible, next-generation UI; webview-ui-toolkit is deprecated |
| Navigation | **Hybrid** — Activity Bar + TreeView + React webview panels | Native VS Code feel + rich detail screens |
| Security | CSP + per-load nonce, `SecretStorage` | Credentials are never written to state/logs |
| Messaging | Typed `{command, payload}` contract (`shared/`) | Host ↔ webview type safety |
| Build | Vite, frozen asset names (`assets/index.js`/`.css`) | Predictable URI mapping |

## Architecture
```text
streamlens/
├── src/                     # Extension host (Node.js / VS Code API)
│   ├── extension.ts         # activate/deactivate, command & view registration
│   ├── kafka/               # KafkaJS service layer (admin, consumer, producer)
│   ├── connections/         # Cluster config store + SecretStorage
│   ├── serialization/       # String/JSON/binary/Avro/Protobuf ser-deser
│   ├── schema-registry/     # Confluent Schema Registry client
│   ├── views/               # TreeDataProviders (clusters, topics, groups)
│   ├── panels/              # Webview panel controllers + CSP/nonce host
│   └── messaging/           # Typed message contracts (host side)
├── shared/                  # Shared host & webview types
├── webview-ui/              # React + Tailwind frontend (Vite)
├── package.json             # Extension manifest (contributes/commands/views)
└── LICENSE · README · CONTRIBUTING · CODE_OF_CONDUCT
```

## Phase Map
| Phase | Title | Dependencies | Status |
|-----|--------|-----------|--------|
| [0](phase-0-foundations.md) | Foundations & Scaffolding | — | ✅ Done |
| [1](phase-1-cluster-management.md) | Cluster Management | 0 | ✅ Done |
| [2](phase-2-topic-browser.md) | Topic Browser | 1 | ✅ Done |
| [3](phase-3-consumer-groups.md) | Consumer Groups | 1 | ✅ Done |
| [4](phase-4-serialization-consumer.md) | Serialization & Message Consumer | 2 | ✅ Done |
| [5](phase-5-message-producer.md) | Message Producer | 4 | ✅ Done |
| [5.5](phase-5.5-ui-hardening.md) | UI/UX Hardening (scroll, multi-panel, logo, i18n, semantic tokens) | 1–5 | ✅ Done |
| [6](phase-6-schema-registry.md) | Schema Registry | 4 | ✅ Done |
| [7](phase-7-acl-metadata.md) | ACL Viewer & KRaft/ZooKeeper Metadata | 1 | ✅ ACL viewer done (v1.2.0); metadata moved to 9 |
| [8](phase-8-polish-release.md) | Polish, UX & Release | 3,5,6,7 | ✅ Done — on Marketplace + Open VSX since v1.0.0 |
| [9](phase-9-kraft-zookeeper-metadata.md) | KRaft/ZooKeeper Metadata Viewer (closes Phase 7 metadata scope) | 1,7 | ✅ Done (unreleased) |
| [10](phase-10-agentic-integration.md) | Agentic Integration (MCP server, skills, verify CLI, Homebrew) | 1–8 (9 optional) | 🚧 10.1 read-only MCP + 10.2 verify loop done on `release/phase-10`; 10.3–10.4 open |

## Covered Features
- ✅ Cluster Management — multi-cluster, broker list, cluster health
- ✅ Topic Browser — topic list, partition details, config view/edit
- ✅ Consumer Groups — offset tracking, lag monitoring, reset offset
- ✅ Message Producer — key/value/headers, schema support
- ✅ Message Consumer — real-time consume, seek by offset/timestamp, filtering
- ✅ Schema Registry — Avro/Protobuf/JSON browse/validate
- ✅ ACL Viewer — permission list (filterable, read-only) + broker config viewer
- ✅ Serialization — Avro, Protobuf, JSON, String, binary deserializer
- ✅ ZooKeeper/KRaft — metadata viewing ([Phase 9](phase-9-kraft-zookeeper-metadata.md))
- ⏳ Agentic integration — MCP server, skills, `streamlens verify` CLI (planned in [Phase 10](phase-10-agentic-integration.md))

## General Principles
- **Security:** Credentials are stored only in `SecretStorage`; never write plaintext to logs/state.
- **Performance:** Introduce virtualization and pagination early for large topic/message volumes.
- **Theme compatibility:** Derive colors from VS Code CSS variables (`var(--vscode-*)`).
- **Testing:** Each phase has its own unit tests plus integration tests with `docker-compose` where possible.
