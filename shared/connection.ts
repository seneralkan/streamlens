/**
 * Shared cluster connection types.
 *
 * Non-secret metadata lives in extension state; secret material (passwords,
 * keys) is stored separately in VS Code `SecretStorage` and referenced by the
 * connection id.
 */

export type SaslMechanism = "plain" | "scram-sha-256" | "scram-sha-512";

export type SecurityProtocol = "PLAINTEXT" | "SASL_PLAINTEXT" | "SASL_SSL" | "SSL";

/** Where a cluster runs. Drives the default agent access (see src/agent/policy.ts). */
export type ClusterEnvironment = "local" | "dev" | "stage" | "prod";

/**
 * What coding agents may do on a cluster. `sandbox` adds producing test
 * records and creating topics, limited to sandbox-prefixed topics outside
 * `local`. Unset means "derive from environment".
 */
export type AgentAccess = "off" | "read" | "sandbox";

/** Non-secret cluster connection metadata persisted in extension state. */
export interface ClusterConnection {
  id: string;
  name: string;
  brokers: string[];
  securityProtocol: SecurityProtocol;
  /** SASL mechanism, present when the protocol uses SASL. */
  saslMechanism?: SaslMechanism;
  /** SASL username; the password is stored in SecretStorage. */
  saslUsername?: string;
  /** Whether TLS certificate validation should be skipped (self-signed). */
  sslRejectUnauthorized?: boolean;
  /** Optional Confluent Schema Registry endpoint. */
  schemaRegistryUrl?: string;
  environment?: ClusterEnvironment;
  agentAccess?: AgentAccess;
}

/** Secret material for a connection, kept out of plain state. */
export interface ClusterSecrets {
  saslPassword?: string;
  sslCa?: string;
  sslCert?: string;
  sslKey?: string;
  schemaRegistryAuth?: string;
}
