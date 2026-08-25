import { Kafka, logLevel, type KafkaConfig, type SASLOptions } from "kafkajs";
import type { ClusterConnection, ClusterSecrets } from "../../shared/connection";

/** True when the protocol negotiates TLS. */
function usesSsl(connection: ClusterConnection): boolean {
  return (
    connection.securityProtocol === "SSL" ||
    connection.securityProtocol === "SASL_SSL"
  );
}

/** True when the protocol negotiates SASL. */
function usesSasl(connection: ClusterConnection): boolean {
  return (
    connection.securityProtocol === "SASL_PLAINTEXT" ||
    connection.securityProtocol === "SASL_SSL"
  );
}

/**
 * Builds a KafkaJS client from a stored connection plus its secrets. Secret
 * material is read only here and passed straight into the client config; it is
 * never logged (logLevel is silenced).
 */
export function createKafkaClient(
  connection: ClusterConnection,
  secrets: ClusterSecrets | undefined
): Kafka {
  const config: KafkaConfig = {
    clientId: "streamlens",
    brokers: connection.brokers,
    connectionTimeout: 10_000,
    requestTimeout: 30_000,
    retry: { retries: 2, initialRetryTime: 300 },
    logLevel: logLevel.NOTHING,
  };

  if (usesSsl(connection)) {
    config.ssl = {
      rejectUnauthorized: connection.sslRejectUnauthorized ?? true,
      ca: secrets?.sslCa ? [secrets.sslCa] : undefined,
      cert: secrets?.sslCert,
      key: secrets?.sslKey,
    };
  }

  if (usesSasl(connection) && connection.saslMechanism) {
    config.sasl = {
      mechanism: connection.saslMechanism,
      username: connection.saslUsername ?? "",
      password: secrets?.saslPassword ?? "",
    } as SASLOptions;
  }

  return new Kafka(config);
}
