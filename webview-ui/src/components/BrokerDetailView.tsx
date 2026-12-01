import { useMemo, useState } from "react";
import type { BrokerDetail } from "../../../shared/cluster";
import { vscode } from "../vscode";
import { useT } from "../i18n";
import {
  Checkbox,
  EmptyState,
  Icon,
  IconButton,
  Loading,
  Notice,
  PageHeader,
  Properties,
  SearchInput,
  StatusDot,
} from "./ui";
import { SOURCE_LABEL_KEY } from "./TopicDetailView";

/** Read-only view of a single broker's configuration. */
export default function BrokerDetailView({
  clusterId,
  brokerId,
  detail,
}: {
  clusterId: string;
  brokerId: number;
  detail?: BrokerDetail;
}) {
  const t = useT();
  const [filter, setFilter] = useState("");
  const [overriddenOnly, setOverriddenOnly] = useState(false);

  const configs = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (detail?.configs ?? []).filter((c) => {
      if (overriddenOnly && c.source === "default") {
        return false;
      }
      if (q === "") {
        return true;
      }
      return (
        c.name.toLowerCase().includes(q) ||
        (!c.isSensitive && (c.value ?? "").toLowerCase().includes(q))
      );
    });
  }, [detail, filter, overriddenOnly]);

  if (!detail || detail.nodeId !== brokerId || detail.clusterId !== clusterId) {
    return <Loading label={t("broker.loading")} />;
  }

  const refresh = () =>
    vscode.postMessage({
      command: "requestBrokerDetail",
      payload: { clusterId, brokerId },
    });

  const overriddenCount = detail.configs.filter(
    (c) => c.source !== "default"
  ).length;

  return (
    <div className="h-full flex flex-col min-h-0">
      <PageHeader
        icon="server"
        kind={t("broker.kind")}
        title={t("broker.title", { id: detail.nodeId })}
        status={
          detail.isController ? (
            <StatusDot tone="ok" label={t("overview.roleController")} />
          ) : undefined
        }
        actions={
          <IconButton
            icon="refresh"
            label={t("common.refresh")}
            onClick={refresh}
          />
        }
      >
        <Properties
          items={[
            {
              label: t("overview.host"),
              value: detail.host ?? "—",
              mono: true,
            },
            { label: t("overview.port"), value: detail.port ?? "—", mono: true },
            {
              label: t("overview.role"),
              value: detail.isController
                ? t("overview.roleController")
                : t("overview.roleBroker"),
            },
            { label: t("topic.configuration"), value: detail.configs.length },
            { label: t("topic.overriddenConfigs"), value: overriddenCount },
          ]}
        />
      </PageHeader>

      {detail.error && (
        <div className="px-5 pb-3">
          <Notice tone="error" title={t("broker.loadError")}>
            {detail.error}
          </Notice>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-auto">
        <div className="flex items-center gap-4 px-5 py-2.5 flex-wrap">
          <SearchInput
            value={filter}
            onChange={setFilter}
            placeholder={t("topic.searchConfig")}
            className="flex-1 min-w-[180px] max-w-[420px]"
            mono
          />
          <Checkbox
            checked={overriddenOnly}
            onChange={setOverriddenOnly}
            label={t("topic.overriddenOnly")}
          />
          <span className="text-xs text-vscode-desc">{t("broker.readOnly")}</span>
        </div>
        <table className="sl-table">
          <thead>
            <tr>
              <th className="pl-5 w-[42%]">{t("topic.configName")}</th>
              <th>{t("common.value")}</th>
              <th className="w-40 pr-5">{t("topic.source")}</th>
            </tr>
          </thead>
          <tbody>
            {configs.length === 0 ? (
              <tr>
                <td colSpan={3}>
                  <EmptyState icon="filter">{t("topic.noConfigMatch")}</EmptyState>
                </td>
              </tr>
            ) : (
              configs.map((c) => (
                <tr key={c.name}>
                  <td className="pl-5 sl-mono break-all">
                    <span className="inline-flex items-center gap-1.5">
                      {c.name}
                      {c.isReadOnly && (
                        <Icon name="lock-small" className="text-vscode-desc" />
                      )}
                    </span>
                  </td>
                  <td className="sl-mono break-all">
                    {c.isSensitive ? "••••••" : c.value || "—"}
                  </td>
                  <td
                    className={`pr-5 whitespace-nowrap ${
                      c.source === "default" ? "text-vscode-desc" : ""
                    }`}
                  >
                    {t(SOURCE_LABEL_KEY[c.source])}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
