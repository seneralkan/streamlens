import { useMemo, useState } from "react";
import type { AclBinding, AclList } from "../../../shared/acl";
import { vscode } from "../vscode";
import { useT } from "../i18n";
import {
  EmptyState,
  IconButton,
  Loading,
  Notice,
  PageHeader,
  Properties,
  SearchInput,
  Select,
  StatusDot,
  Tag,
} from "./ui";

const ALL = "";

/** Distinct, sorted values of one binding field, for a filter dropdown. */
function distinct(bindings: AclBinding[], key: keyof AclBinding): string[] {
  return [...new Set(bindings.map((b) => b[key]))].sort();
}

/** Read-only, filterable list of the cluster's ACL bindings. */
export default function AclView({
  clusterId,
  acls,
}: {
  clusterId: string;
  acls?: AclList;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [resourceType, setResourceType] = useState(ALL);
  const [operation, setOperation] = useState(ALL);
  const [permission, setPermission] = useState(ALL);

  const bindings = acls?.bindings ?? [];
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return bindings.filter(
      (b) =>
        (resourceType === ALL || b.resourceType === resourceType) &&
        (operation === ALL || b.operation === operation) &&
        (permission === ALL || b.permission === permission) &&
        (q === "" ||
          b.principal.toLowerCase().includes(q) ||
          b.resourceName.toLowerCase().includes(q) ||
          b.host.toLowerCase().includes(q))
    );
  }, [bindings, query, resourceType, operation, permission]);

  if (!acls || acls.clusterId !== clusterId) {
    return <Loading label={t("acl.loading")} />;
  }

  const refresh = () =>
    vscode.postMessage({ command: "requestAcls", payload: { clusterId } });

  const option = (value: string) => (
    <option key={value} value={value}>
      {value}
    </option>
  );

  return (
    <div className="h-full flex flex-col min-h-0">
      <PageHeader
        icon="shield"
        kind={t("acl.kind")}
        title={t("acl.title")}
        actions={
          <IconButton
            icon="refresh"
            label={t("common.refresh")}
            onClick={refresh}
          />
        }
      >
        {acls.status === "ok" && (
          <Properties
            items={[
              { label: t("acl.bindings"), value: bindings.length },
              {
                label: t("acl.principals"),
                value: distinct(bindings, "principal").length,
              },
              {
                label: t("acl.denyRules"),
                value: bindings.filter((b) => b.permission === "DENY").length,
              },
            ]}
          />
        )}
      </PageHeader>

      {acls.status === "securityDisabled" && (
        <EmptyState icon="shield">{t("acl.securityDisabled")}</EmptyState>
      )}
      {acls.status === "unauthorized" && (
        <div className="px-5 pb-3">
          <Notice tone="warning" title={t("acl.unauthorizedTitle")}>
            {t("acl.unauthorized")}
          </Notice>
        </div>
      )}
      {acls.status === "error" && (
        <div className="px-5 pb-3">
          <Notice tone="error" title={t("acl.loadError")}>
            {acls.error}
          </Notice>
        </div>
      )}

      {acls.status === "ok" &&
        (bindings.length === 0 ? (
          <EmptyState icon="shield">{t("acl.empty")}</EmptyState>
        ) : (
          <div className="flex-1 min-h-0 overflow-auto">
            <div className="flex items-center gap-3 px-5 py-2.5 flex-wrap">
              <SearchInput
                value={query}
                onChange={setQuery}
                placeholder={t("acl.search")}
                className="flex-1 min-w-[180px] max-w-[360px]"
                mono
              />
              <Select
                aria-label={t("acl.resourceType")}
                value={resourceType}
                onChange={(e) => setResourceType(e.target.value)}
              >
                <option value={ALL}>{t("acl.allResourceTypes")}</option>
                {distinct(bindings, "resourceType").map(option)}
              </Select>
              <Select
                aria-label={t("acl.operation")}
                value={operation}
                onChange={(e) => setOperation(e.target.value)}
              >
                <option value={ALL}>{t("acl.allOperations")}</option>
                {distinct(bindings, "operation").map(option)}
              </Select>
              <Select
                aria-label={t("acl.permission")}
                value={permission}
                onChange={(e) => setPermission(e.target.value)}
              >
                <option value={ALL}>{t("acl.allPermissions")}</option>
                {distinct(bindings, "permission").map(option)}
              </Select>
            </div>
            <table className="sl-table">
              <thead>
                <tr>
                  <th className="pl-5">{t("acl.principal")}</th>
                  <th>{t("acl.resourceType")}</th>
                  <th>{t("acl.resource")}</th>
                  <th>{t("acl.operation")}</th>
                  <th>{t("acl.permission")}</th>
                  <th className="pr-5">{t("overview.host")}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <EmptyState icon="filter">{t("acl.noMatch")}</EmptyState>
                    </td>
                  </tr>
                ) : (
                  filtered.map((b, i) => (
                    <tr key={i}>
                      <td className="pl-5 sl-mono break-all">{b.principal}</td>
                      <td>{b.resourceType}</td>
                      <td className="sl-mono break-all">
                        <span className="inline-flex items-center gap-1.5">
                          {b.resourceName}
                          {b.patternType !== "LITERAL" && (
                            <Tag>{b.patternType}</Tag>
                          )}
                        </span>
                      </td>
                      <td className="sl-mono">{b.operation}</td>
                      <td>
                        <StatusDot
                          tone={b.permission === "ALLOW" ? "ok" : "error"}
                          label={b.permission}
                        />
                      </td>
                      <td className="pr-5 sl-mono">{b.host}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ))}
    </div>
  );
}
