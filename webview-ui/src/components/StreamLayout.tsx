/**
 * Shared layout for the live stream screens (consumer and producer): an
 * editor-title-like bar, a resizable configuration sidebar, a virtualized
 * record grid with per-column filters, a resizable detail split and a status
 * bar.
 */
import type { ReactNode } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { TopicSchemas } from "../../../shared/schema";
import { SCHEMA_TYPE_LABEL } from "../../../shared/schema";
import { useT } from "../i18n";
import {
  CodeBlock,
  EmptyState,
  Icon,
  IconButton,
  Pane,
  Sash,
  StatusDot,
  Tag,
  type Tone,
  useSplit,
} from "./ui";

const ROW_HEIGHT = 24;
const OVERSCAN = 10;

/* ── Frame ────────────────────────────────────────────────────────────── */

export function StreamFrame({
  icon,
  kind,
  topic,
  tone,
  statusLabel,
  toolbar,
  primary,
  notice,
  sidebar,
  children,
}: {
  icon: string;
  kind: string;
  topic: string;
  tone: Tone;
  statusLabel: string;
  toolbar: ReactNode;
  primary: ReactNode;
  notice?: ReactNode;
  sidebar: ReactNode;
  children: ReactNode;
}) {
  const t = useT();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const split = useSplit({ initial: 320, min: 240, max: 620, axis: "x" });

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="sl-titlebar">
        <Icon name={icon} className="text-vscode-desc" />
        <span className="sl-mono font-semibold truncate text-[13px]" title={topic}>
          {topic}
        </span>
        <span className="text-vscode-desc text-xs shrink-0">{kind}</span>
        <span className="ml-1 shrink-0">
          <StatusDot tone={tone} label={statusLabel} />
        </span>
        <span className="flex-1" />
        <IconButton
          icon="layout-sidebar-left"
          label={t("stream.toggleSidebar")}
          pressed={sidebarOpen}
          onClick={() => setSidebarOpen((v) => !v)}
        />
        {toolbar}
        <span className="ml-2 shrink-0">{primary}</span>
      </div>
      {notice && <div className="px-3 pt-3">{notice}</div>}
      <div className="flex flex-1 min-h-0">
        {sidebarOpen && (
          <>
            <aside
              style={{ width: split.size }}
              className="shrink-0 min-h-0 overflow-y-auto"
              aria-label={t("common.configuration")}
            >
              {sidebar}
            </aside>
            <Sash {...split.sashProps} />
          </>
        )}
        <main className="flex-1 min-w-0 min-h-0 flex flex-col">{children}</main>
      </div>
    </div>
  );
}

/* ── Virtualized grid ─────────────────────────────────────────────────── */

export interface GridColumn<T> {
  id: string;
  label: string;
  /** CSS grid track, e.g. "72px" or "2fr". */
  width: string;
  render: (row: T) => ReactNode;
  muted?: boolean;
  align?: "right";
  filterable?: boolean;
}

export function RecordGrid<T>({
  columns,
  rows,
  rowKey,
  isSelected,
  onSelect,
  filters,
  onFilterChange,
  empty,
}: {
  columns: GridColumn<T>[];
  rows: T[];
  rowKey: (row: T, index: number) => string;
  isSelected: (row: T) => boolean;
  onSelect: (row: T) => void;
  filters: Record<string, string>;
  onFilterChange: (id: string, value: string) => void;
  empty: ReactNode;
}) {
  const t = useT();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(480);
  const template = columns.map((c) => c.width).join(" ");

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") {
      return;
    }
    const ro = new ResizeObserver(() => setViewportH(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const total = rows.length;
  const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const end = Math.min(total, start + Math.ceil(viewportH / ROW_HEIGHT) + OVERSCAN * 2);

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div role="row" className="sl-grid-head" style={{ gridTemplateColumns: template }}>
        {columns.map((c) => (
          <span
            key={c.id}
            role="columnheader"
            className={c.align === "right" ? "text-right truncate" : "truncate"}
          >
            {c.label}
          </span>
        ))}
      </div>
      <div
        className="sl-grid-head sl-grid-filters h-auto font-normal"
        style={{ gridTemplateColumns: template }}
      >
        {columns.map((c) =>
          c.filterable ? (
            <div key={c.id} className="sl-search">
              <Icon name="filter" />
              <input
                value={filters[c.id] ?? ""}
                onChange={(e) => onFilterChange(c.id, e.target.value)}
                placeholder={t("stream.filter")}
                aria-label={`${t("stream.filter")} ${c.label}`}
                className="sl-input sl-mono w-full h-[22px]"
              />
            </div>
          ) : (
            <span key={c.id} />
          )
        )}
      </div>
      <div
        ref={scrollRef}
        role="grid"
        aria-rowcount={total}
        onScroll={(e) => {
          setScrollTop(e.currentTarget.scrollTop);
          setViewportH(e.currentTarget.clientHeight);
        }}
        className="flex-1 min-h-0 overflow-y-auto"
      >
        {total === 0 ? (
          empty
        ) : (
          <div style={{ height: total * ROW_HEIGHT, position: "relative" }}>
            {rows.slice(start, end).map((row, i) => {
              const index = start + i;
              return (
                <div
                  key={rowKey(row, index)}
                  role="row"
                  aria-selected={isSelected(row)}
                  onClick={() => onSelect(row)}
                  className="sl-grid-row"
                  style={{
                    gridTemplateColumns: template,
                    position: "absolute",
                    top: index * ROW_HEIGHT,
                    height: ROW_HEIGHT,
                    left: 0,
                    right: 0,
                  }}
                >
                  {columns.map((c) => (
                    <span
                      key={c.id}
                      role="gridcell"
                      className={[
                        "truncate",
                        c.muted && "sl-cell-muted",
                        c.align === "right" && "text-right tabular-nums",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {c.render(row)}
                    </span>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function GridEmpty({ icon, children }: { icon: string; children: ReactNode }) {
  return <EmptyState icon={icon}>{children}</EmptyState>;
}

/* ── Detail split ─────────────────────────────────────────────────────── */

/** Bottom split pane showing the selected record. Resizable via its sash. */
export function DetailSplit({
  meta,
  onClose,
  children,
}: {
  meta: { label: string; value: ReactNode }[];
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useT();
  const split = useSplit({ initial: 280, min: 120, max: 900, axis: "y", reverse: true });
  return (
    <>
      <Sash {...split.sashProps} />
      <section
        style={{ height: split.size }}
        className="shrink-0 flex flex-col min-h-0"
        aria-label={t("stream.details")}
      >
        <div className="flex items-center gap-4 h-8 pl-3 pr-1.5 shrink-0 text-xs">
          <span className="sl-label">{t("stream.details")}</span>
          {meta.map((m) => (
            <span key={m.label} className="inline-flex gap-1.5 whitespace-nowrap">
              <span className="text-vscode-desc">{m.label}</span>
              <span className="sl-mono">{m.value}</span>
            </span>
          ))}
          <span className="flex-1" />
          <IconButton icon="close" label={t("common.close")} onClick={onClose} />
        </div>
        <div className="flex-1 min-h-0 overflow-auto px-3 pb-3">{children}</div>
      </section>
    </>
  );
}

/** Key / value / headers body used by both detail panes. */
export function RecordBody({
  keyText,
  keyFormat,
  keyError,
  valueText,
  valueFormat,
  valueError,
  headers,
  error,
}: {
  keyText: string | null;
  keyFormat?: string;
  keyError?: string;
  valueText: string | null;
  valueFormat?: string;
  valueError?: string;
  headers: { key: string; value: string }[];
  error?: string;
}) {
  const t = useT();
  return (
    <div className="flex flex-col gap-3">
      {error && (
        <div className="sl-notice sl-notice--error">
          <Icon name="error" />
          <span className="break-words">{error}</span>
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-4">
        <CodeBlock
          title={t("common.key")}
          format={keyFormat}
          text={keyText}
          error={keyError}
        />
        <CodeBlock
          title={t("common.value")}
          format={valueFormat}
          text={valueText}
          error={valueError}
        />
      </div>
      {headers.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="sl-label">{t("producer.headers")}</span>
          <table className="sl-table">
            <tbody className="sl-mono">
              {headers.map((h, i) => (
                <tr key={i}>
                  <td className="w-[30%] font-semibold">{h.key || "—"}</td>
                  <td className="text-vscode-desc break-all">{h.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ── Sidebar helpers ──────────────────────────────────────────────────── */

/** Sidebar pane listing the topic's registry subjects. */
export function SchemaPane({ schema }: { schema?: TopicSchemas }) {
  const t = useT();
  if (!schema?.registryConfigured || (!schema.key && !schema.value)) {
    return null;
  }
  const rows = [
    schema.key && { label: t("topic.schemaKey"), info: schema.key },
    schema.value && { label: t("topic.schemaValue"), info: schema.value },
  ].filter(Boolean) as { label: string; info: NonNullable<TopicSchemas["value"]> }[];
  return (
    <Pane title={t("topic.schema")}>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-2 min-w-0">
          <span className="text-xs text-vscode-desc w-10 shrink-0">{r.label}</span>
          <Tag>{SCHEMA_TYPE_LABEL[r.info.schemaType]}</Tag>
          <span className="sl-mono truncate" title={r.info.subject}>
            {r.info.subject}
          </span>
        </div>
      ))}
    </Pane>
  );
}

/** Live session clock for the status bar. */
export function useElapsed(running: boolean, startedAt?: number): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!running) {
      return;
    }
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [running]);
  return startedAt ? Math.max(0, now - startedAt) : 0;
}

export function StatusBar({
  items,
  right,
}: {
  items: { icon: string; text: string; title?: string }[];
  right?: ReactNode;
}) {
  return (
    <div className="sl-statusbar" role="status">
      {items.map((item) => (
        <span key={item.icon} title={item.title}>
          <Icon name={item.icon} />
          {item.text}
        </span>
      ))}
      <span className="flex-1" />
      {right}
    </div>
  );
}
