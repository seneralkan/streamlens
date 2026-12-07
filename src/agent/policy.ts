import type { AgentAccess, ClusterConnection } from "../../shared/connection";

const RANK: Record<AgentAccess, number> = { off: 0, read: 1, sandbox: 2 };

/**
 * Effective agent tier for a cluster. Prod never goes above read; local and
 * dev default to sandbox; anything unlabelled stays read-only.
 */
export function agentTier(c: Pick<ClusterConnection, "environment" | "agentAccess">): AgentAccess {
  const wanted =
    c.agentAccess ?? (c.environment === "local" || c.environment === "dev" ? "sandbox" : "read");
  return c.environment === "prod" && wanted === "sandbox" ? "read" : wanted;
}

export function allows(tier: AgentAccess, needed: AgentAccess): boolean {
  return RANK[tier] >= RANK[needed];
}

/** Sandbox writes: any topic on a local cluster, otherwise prefixed topics only. */
export function canWriteTopic(
  c: Pick<ClusterConnection, "environment">,
  topic: string,
  prefixes: string[]
): boolean {
  return c.environment === "local" || prefixes.some((p) => p && topic.startsWith(p));
}
