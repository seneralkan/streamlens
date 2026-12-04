import type { Admin } from "kafkajs";
import {
  AclOperationTypes,
  AclPermissionTypes,
  AclResourceTypes,
  ResourcePatternTypes,
} from "kafkajs";
import type {
  AclBinding,
  AclList,
  AclPatternType,
  AclPermission,
  AclResourceType,
} from "../../shared/acl";

/**
 * Read-only ACL listing through the KafkaJS admin client. Clusters without an
 * authorizer answer SECURITY_DISABLED and principals without DESCRIBE on the
 * cluster answer CLUSTER_AUTHORIZATION_FAILED; both are reported as statuses
 * so the view can explain them instead of crashing.
 */

const RESOURCE_TYPE: Partial<Record<number, AclResourceType>> = {
  [AclResourceTypes.TOPIC]: "TOPIC",
  [AclResourceTypes.GROUP]: "GROUP",
  [AclResourceTypes.CLUSTER]: "CLUSTER",
  [AclResourceTypes.TRANSACTIONAL_ID]: "TRANSACTIONAL_ID",
  [AclResourceTypes.DELEGATION_TOKEN]: "DELEGATION_TOKEN",
};

const PATTERN_TYPE: Partial<Record<number, AclPatternType>> = {
  [ResourcePatternTypes.LITERAL]: "LITERAL",
  [ResourcePatternTypes.PREFIXED]: "PREFIXED",
  [ResourcePatternTypes.MATCH]: "MATCH",
};

const PERMISSION: Partial<Record<number, AclPermission>> = {
  [AclPermissionTypes.ALLOW]: "ALLOW",
  [AclPermissionTypes.DENY]: "DENY",
};

/**
 * Operation code → name. KafkaJS ships AclOperationTypes as a plain object at
 * runtime (its `enum` is only a typing), so there is no reverse mapping to
 * index into; build one from the entries instead.
 */
const OPERATION_NAME = new Map<number, string>(
  Object.entries(AclOperationTypes)
    .filter((entry): entry is [string, number] => typeof entry[1] === "number")
    .map(([name, code]) => [code, name])
);

function operationName(op: number): string {
  return OPERATION_NAME.get(op) ?? "UNKNOWN";
}

/** Fetches every ACL binding on the cluster (an all-ANY filter). */
export async function listAcls(admin: Admin): Promise<AclBinding[]> {
  const { resources } = await admin.describeAcls({
    resourceType: AclResourceTypes.ANY,
    resourcePatternType: ResourcePatternTypes.ANY,
    operation: AclOperationTypes.ANY,
    permissionType: AclPermissionTypes.ANY,
  });
  const bindings: AclBinding[] = [];
  for (const resource of resources) {
    for (const acl of resource.acls) {
      bindings.push({
        resourceType: RESOURCE_TYPE[resource.resourceType] ?? "UNKNOWN",
        resourceName: resource.resourceName,
        patternType: PATTERN_TYPE[resource.resourcePatternType] ?? "UNKNOWN",
        principal: acl.principal,
        host: acl.host,
        operation: operationName(acl.operation),
        permission: PERMISSION[acl.permissionType] ?? "UNKNOWN",
      });
    }
  }
  return bindings.sort(
    (a, b) =>
      a.resourceType.localeCompare(b.resourceType) ||
      a.resourceName.localeCompare(b.resourceName) ||
      a.principal.localeCompare(b.principal) ||
      a.operation.localeCompare(b.operation)
  );
}

/** Kafka protocol error type of a KafkaJS error, if any. */
function protocolErrorType(err: unknown): string | undefined {
  const e = err as { type?: unknown; cause?: { type?: unknown } } | undefined;
  const type = e?.type ?? e?.cause?.type;
  return typeof type === "string" ? type : undefined;
}

/** Lists ACLs and folds the expected "no ACL access" errors into a status. */
export async function describeClusterAcls(
  admin: Admin,
  clusterId: string
): Promise<AclList> {
  try {
    return { clusterId, status: "ok", bindings: await listAcls(admin) };
  } catch (err) {
    switch (protocolErrorType(err)) {
      case "SECURITY_DISABLED":
        return { clusterId, status: "securityDisabled", bindings: [] };
      case "CLUSTER_AUTHORIZATION_FAILED":
        return { clusterId, status: "unauthorized", bindings: [] };
      default:
        return {
          clusterId,
          status: "error",
          bindings: [],
          error: err instanceof Error ? err.message : String(err),
        };
    }
  }
}
