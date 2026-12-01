/**
 * Shared ACL types used by both the extension host and the webview.
 *
 * Kafka's numeric ACL enums are normalised to their upper-case names on the
 * host so the webview can render and filter them without KafkaJS.
 */

/** Resource kinds an ACL can protect (Kafka `ResourceType`). */
export type AclResourceType =
  | "TOPIC"
  | "GROUP"
  | "CLUSTER"
  | "TRANSACTIONAL_ID"
  | "DELEGATION_TOKEN"
  | "UNKNOWN";

/** How the resource name is matched (Kafka `PatternType`). */
export type AclPatternType = "LITERAL" | "PREFIXED" | "MATCH" | "UNKNOWN";

/** Whether the binding grants or denies the operation. */
export type AclPermission = "ALLOW" | "DENY" | "UNKNOWN";

/** A single ACL binding: one principal × operation on one resource. */
export interface AclBinding {
  resourceType: AclResourceType;
  resourceName: string;
  patternType: AclPatternType;
  principal: string;
  host: string;
  /** Operation name, e.g. READ, WRITE, DESCRIBE_CONFIGS. */
  operation: string;
  permission: AclPermission;
}

/**
 * Outcome of listing ACLs. Clusters without an authorizer and principals
 * without DESCRIBE on the cluster are expected states, not crashes, so they
 * get their own status instead of a raw error.
 */
export type AclListStatus = "ok" | "securityDisabled" | "unauthorized" | "error";

/** ACL list for a cluster, as pushed to the ACL view. */
export interface AclList {
  clusterId: string;
  status: AclListStatus;
  bindings: AclBinding[];
  /** Broker error text when status is "error". */
  error?: string;
}
