import { useMemo, useState, type ReactNode } from "react";
import { useT } from "../i18n";
import { Button, Switch, TextArea, TextInput } from "./ui";

export type ConfigEditorItem = {
  name: string;
  value: string;
  readOnly?: boolean;
  sensitive?: boolean;
  /** Yellow marker (e.g. topic-level override). */
  marked?: boolean;
  sourceLabel?: string;
  changed?: boolean;
};

export type ConfigViewMode = "table" | "json";

function itemsToJsonText(items: ConfigEditorItem[]): string {
  const acc: Record<string, string> = {};
  for (const item of items) {
    if (!item.name) {
      continue;
    }
    acc[item.name] = item.value;
  }
  return JSON.stringify(acc, null, 2);
}

function jsonValueToString(raw: unknown): string {
  if (raw === null || raw === undefined) {
    return "";
  }
  if (typeof raw === "string") {
    return raw;
  }
  if (typeof raw === "number" || typeof raw === "boolean") {
    return String(raw);
  }
  return JSON.stringify(raw);
}

function parseJsonObject(text: string): Record<string, string> | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }
  const acc: Record<string, string> = {};
  for (const [name, raw] of Object.entries(parsed as Record<string, unknown>)) {
    acc[name] = jsonValueToString(raw);
  }
  return acc;
}

function applyParsed(
  parsed: Record<string, string>,
  previous: ConfigEditorItem[],
  allowAddRemove: boolean
): ConfigEditorItem[] {
  if (allowAddRemove) {
    return Object.entries(parsed).map(([name, value]) => {
      const prev = previous.find((p) => p.name === name);
      return prev ? { ...prev, name, value } : { name, value };
    });
  }

  const previousNames = new Set(previous.map((p) => p.name));
  const next = previous.map((item) => {
    if (item.readOnly || !(item.name in parsed)) {
      return item;
    }
    return { ...item, value: parsed[item.name] };
  });
  for (const [name, value] of Object.entries(parsed)) {
    if (!previousNames.has(name)) {
      next.push({ name, value });
    }
  }
  return next;
}

export function ConfigEditor({
  items,
  onChange,
  allowAddRemove = false,
  filterable = false,
  filterExtra,
  extraFilter,
  headerLeft,
  headerRight,
  footer,
  emptyHint,
  markedTitle,
  variant = "card",
  dense = false,
  onValidChange,
  exportOptions = { enabled: false },
}: {
  items: ConfigEditorItem[];
  onChange: (items: ConfigEditorItem[]) => void;
  allowAddRemove?: boolean;
  filterable?: boolean;
  filterExtra?: ReactNode;
  extraFilter?: (item: ConfigEditorItem) => boolean;
  headerLeft?: ReactNode;
  headerRight?: ReactNode;
  footer?: ReactNode;
  emptyHint?: string;
  markedTitle?: string;
  variant?: "card" | "plain";
  dense?: boolean;
  onValidChange?: (valid: boolean) => void;
  exportOptions?: {
    enabled?: boolean;
    filename?: string;
  };
}) {
  const t = useT();
  const [viewMode, setViewMode] = useState<ConfigViewMode>("table");
  const [jsonText, setJsonText] = useState("");
  const [jsonError, setJsonError] = useState(false);
  const [filter, setFilter] = useState("");

  const setValid = (valid: boolean) => {
    onValidChange?.(valid);
  };

  const showSource = items.some((item) => item.sourceLabel !== undefined);

  const filteredItems = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return items
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => {
        if (extraFilter && !extraFilter(item)) {
          return false;
        }
        if (q === "") {
          return true;
        }
        return (
          item.name.toLowerCase().includes(q) ||
          item.value.toLowerCase().includes(q)
        );
      });
  }, [items, filter, extraFilter]);

  const switchTo = (mode: ConfigViewMode) => {
    if (mode === "json") {
      setJsonText(itemsToJsonText(items));
      setJsonError(false);
      setValid(true);
    } else {
      setJsonError(false);
      setValid(true);
    }
    setViewMode(mode);
  };

  const updateJson = (text: string) => {
    setJsonText(text);
    const parsed = parseJsonObject(text);
    if (!parsed) {
      setJsonError(true);
      setValid(false);
      return;
    }
    setJsonError(false);
    setValid(true);
    onChange(applyParsed(parsed, items, allowAddRemove));
  };

  const updateItem = (index: number, patch: Partial<ConfigEditorItem>) => {
    onChange(items.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const removeItem = (index: number) => {
    onChange(items.filter((_, i) => i !== index));
  };

  const addItem = () => {
    onChange([...items, { name: "", value: "" }]);
  };

  const shell =
    variant === "card"
      ? "rounded-xl border border-vscode-border-strong bg-vscode-surface-raised overflow-hidden"
      : "flex flex-col gap-2";

  const headerClass =
    variant === "card"
      ? "px-4 py-2.5 border-b border-vscode-border-subtle flex items-center justify-between gap-3 flex-wrap"
      : "flex items-center justify-between gap-3 flex-wrap";

  return (
    <section className={shell}>
      <div className={headerClass}>
        <div className="flex items-center gap-2 min-w-0">{headerLeft}</div>
        <div className="flex items-center gap-2 flex-wrap justify-end">
          <span className="text-[11px] text-vscode-desc">
            {t("common.configuration.viewMode")} :{" "}
            {viewMode === "json"
              ? t("common.configuration.viewMode.json")
              : t("common.configuration.viewMode.table")}
          </span>
          <Switch
            checked={viewMode === "json"}
            onChange={(checked) => switchTo(checked ? "json" : "table")}
          />
          {allowAddRemove && viewMode === "table" && (
            <Button variant="secondary" onClick={addItem}>
              {t("common.addWithPlus")}
            </Button>
          )}
          {headerRight}
        </div>
      </div>

      {filterable && viewMode === "table" && (
        <div
          className={
            variant === "card"
              ? "px-4 py-2 border-b border-vscode-border-subtle flex items-center gap-3 flex-wrap"
              : "flex items-center gap-3 flex-wrap"
          }
        >
          <TextInput
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t("common.configuration.search")}
            className="flex-1 min-w-[160px] font-mono"
          />
          {filterExtra}
        </div>
      )}

      {viewMode === "json" ? (
        <div
          className={
            variant === "card"
              ? "p-3 flex flex-col gap-2"
              : "flex flex-col gap-2"
          }
        >
          <TextArea
            value={jsonText}
            spellCheck={false}
            aria-invalid={jsonError}
            className={
              dense
                ? "text-xs min-h-[10rem] max-h-[24rem] resize-y w-full"
                : "text-xs min-h-[24rem] max-h-[36rem] resize-y w-full"
            }
            onChange={(e) => updateJson(e.target.value)}
          />
          { exportOptions.enabled && (
            <div id="json-view-controls" className="flex items-center gap-2">
              <div className="flex-1" />
                <div className="flex items-center gap-2">
                <div className="flex-1" />
                <span className="text-[11px] text-vscode-desc">
                  {t("common.json.viewHint")}
                </span>
              </div>
              <Button
                variant="secondary"
                onClick={() => {
                  navigator.clipboard.writeText(jsonText);                
                }}
              >
                {t("common.copyToClipboard")}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  const blob = new Blob([jsonText], { type: "application/json" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `${exportOptions?.filename ?? "config.json"}`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
              >
              {t("common.json.export")}
            </Button>
          </div>
          )}
          <div className="flex-1" />
          {jsonError && (
            <p
              className="text-[11px] m-0"
              style={{ color: "var(--vscode-errorForeground)" }}
            >
              {t("common.configuration.jsonInvalid")}
            </p>
          )}
        </div>
      ) : items.length === 0 && emptyHint ? (
        <p
          className={
            variant === "card"
              ? "text-vscode-desc text-xs m-0 px-4 py-4"
              : "text-vscode-desc text-xs m-0"
          }
        >
          {emptyHint}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-left text-vscode-desc bg-vscode-surface">
                <th className="py-2 px-4 font-medium w-1/3">
                  {t("common.key")}
                </th>
                <th className="py-2 px-4 font-medium">{t("common.value")}</th>
                {showSource && (
                  <th className="py-2 px-4 font-medium">
                    {t("common.configuration.source")}
                  </th>
                )}
                {allowAddRemove && <th className="py-2 px-2 w-8" />}
              </tr>
            </thead>
            <tbody>
              {filteredItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={
                      2 + (showSource ? 1 : 0) + (allowAddRemove ? 1 : 0)
                    }
                    className="py-6 px-4 text-center text-vscode-desc text-sm"
                  >
                    {t("common.configuration.noMatch")}
                  </td>
                </tr>
              ) : (
                filteredItems.map(({ item, index }) => {
                  return (
                    <tr
                      key={allowAddRemove ? index : item.name}
                      className="border-t border-vscode-border-subtle align-top hover:bg-vscode-surface-hover transition-colors"
                    >
                      <td className="py-2 px-4 font-mono break-all">
                        {allowAddRemove ? (
                          <TextInput
                            value={item.name}
                            onChange={(e) =>
                              updateItem(index, { name: e.target.value })
                            }
                            placeholder={t("common.key")}
                            className="w-full font-mono"
                          />
                        ) : (
                          <span className="flex items-center gap-1.5">
                            {item.marked && (
                              <span
                                className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
                                style={{
                                  backgroundColor:
                                    "var(--vscode-charts-yellow)",
                                }}
                                title={markedTitle}
                              />
                            )}
                            {item.name}
                            {item.readOnly && (
                              <span className="ml-1 text-[10px] text-vscode-desc">
                                {t("common.configuration.readOnly")}
                              </span>
                            )}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-4">
                        {item.readOnly ? (
                          <span className="font-mono break-all text-vscode-desc">
                            {item.sensitive ? "••••••" : item.value || "—"}
                          </span>
                        ) : (
                          <TextInput
                            value={item.value}
                            placeholder={t("common.value")}
                            className={`w-full font-mono ${
                              item.changed ? "border-vscode-accent" : ""
                            }`}
                            onChange={(e) =>
                              updateItem(index, { value: e.target.value })
                            }
                          />
                        )}
                      </td>
                      {showSource && (
                        <td className="py-2 px-4 whitespace-nowrap">
                          {item.sourceLabel && (
                            <span
                              className="text-[10px] px-1.5 py-0.5 rounded"
                              style={
                                item.marked
                                  ? {
                                      backgroundColor:
                                        "var(--vscode-badge-background)",
                                      color:
                                        "var(--vscode-badge-foreground)",
                                    }
                                  : {
                                      color:
                                        "var(--vscode-descriptionForeground)",
                                    }
                              }
                            >
                              {item.sourceLabel}
                            </span>
                          )}
                        </td>
                      )}
                      {allowAddRemove && (
                        <td className="py-2 px-2">
                          <button
                            type="button"
                            onClick={() => removeItem(index)}
                            className="text-vscode-desc hover:text-vscode-fg px-2"
                            aria-label={t("common.remove")}
                          >
                            ✕
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {footer}
    </section>
  );
}
