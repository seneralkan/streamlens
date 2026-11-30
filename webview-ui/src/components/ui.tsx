/**
 * Native-feeling building blocks shared by every StreamLens screen. Visual
 * rules live in index.css (`.sl-*` classes); these components only provide
 * structure, accessibility and behavior. Icons are VS Code codicons.
 */
import type { ReactNode } from "react";
import { useCallback, useRef, useState } from "react";
import type { ConnectionStatus } from "../../../shared/cluster";
import { useT } from "../i18n";

const cx = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(" ");

/* ── Icons & buttons ──────────────────────────────────────────────────── */

export function Icon({
  name,
  className,
  spin,
  style,
}: {
  name: string;
  className?: string;
  spin?: boolean;
  style?: React.CSSProperties;
}) {
  return (
    <i
      aria-hidden="true"
      style={style}
      className={cx(
        "codicon",
        `codicon-${name}`,
        spin && "codicon-modifier-spin",
        className
      )}
    />
  );
}

export function Button({
  children,
  onClick,
  variant = "primary",
  icon,
  disabled,
  type = "button",
  title,
  className,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary";
  icon?: string;
  disabled?: boolean;
  type?: "button" | "submit";
  title?: string;
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cx("sl-btn", `sl-btn--${variant}`, className)}
    >
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

/** A 24px toolbar action. `label` is the accessible name and tooltip. */
export function IconButton({
  icon,
  label,
  onClick,
  disabled,
  pressed,
  spin,
}: {
  icon: string;
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  pressed?: boolean;
  spin?: boolean;
}) {
  return (
    <button
      type="button"
      className="sl-icon-btn"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
    >
      <Icon name={icon} spin={spin} />
    </button>
  );
}

export function ToolbarSeparator() {
  return <span className="sl-toolbar-sep" aria-hidden="true" />;
}

/* ── Form controls ────────────────────────────────────────────────────── */

/** Settings-editor style field: label, optional description, then control. */
export function Field({
  label,
  children,
  hint,
  className,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  className?: string;
}) {
  return (
    <label className={cx("sl-field", className)}>
      <span className="sl-field-label">{label}</span>
      {hint && <span className="sl-field-hint">{hint}</span>}
      {children}
    </label>
  );
}

/** Compact sidebar field: small muted label above the control. */
export function MiniField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1 min-w-0">
      <span className="text-xs text-vscode-desc break-all">{label}</span>
      {children}
    </label>
  );
}

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx("sl-input", props.className)} />;
}

export function TextArea(
  props: React.TextareaHTMLAttributes<HTMLTextAreaElement>
) {
  return (
    <textarea
      spellCheck={false}
      {...props}
      className={cx("sl-input", props.className)}
    />
  );
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cx("sl-input", props.className)} />;
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  label,
  className,
  mono,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  className?: string;
  mono?: boolean;
}) {
  return (
    <div className={cx("sl-search", className)}>
      <Icon name="filter" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label ?? placeholder}
        className={cx("sl-input", mono && "sl-mono")}
      />
    </div>
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className="sl-check">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  disabled,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <div className="sl-segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ── Status ───────────────────────────────────────────────────────────── */

export type Tone = "ok" | "warn" | "error" | "idle" | "live";

export function StatusDot({ tone, label }: { tone: Tone; label: string }) {
  return (
    <span className="sl-status">
      <span className={cx("sl-dot", tone !== "idle" && `sl-dot--${tone}`)} />
      {label}
    </span>
  );
}

const CONNECTION_TONE: Record<ConnectionStatus, Tone> = {
  connected: "ok",
  connecting: "warn",
  disconnected: "idle",
  error: "error",
};

export function StatusBadge({ status }: { status: ConnectionStatus }) {
  const t = useT();
  return (
    <StatusDot tone={CONNECTION_TONE[status]} label={t(`status.${status}`)} />
  );
}

export function Tag({ children }: { children: ReactNode }) {
  return <span className="sl-tag">{children}</span>;
}

/** Kept for call sites that label a data format (STRING, JSON, AVRO…). */
export const TypeBadge = Tag;

export function Badge({ children }: { children: ReactNode }) {
  return <span className="sl-badge">{children}</span>;
}

/* ── Page structure ───────────────────────────────────────────────────── */

/**
 * Header for document screens: a small kind label, the entity name, its
 * status, and the page's actions; `children` renders below (usually
 * {@link Properties}).
 */
export function PageHeader({
  icon,
  kind,
  title,
  mono,
  status,
  actions,
  children,
}: {
  icon: string;
  kind: string;
  title: string;
  mono?: boolean;
  status?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="sl-header">
      <div className="sl-header-row">
        <div className="min-w-0">
          <span className="sl-eyebrow">
            <Icon name={icon} />
            {kind}
          </span>
          <div className="flex items-center gap-3 min-w-0">
            <h1 className={cx("sl-title", mono && "sl-mono")} title={title}>
              {title}
            </h1>
            {status}
          </div>
        </div>
        {actions && (
          <div className="flex items-center gap-1.5 shrink-0 pt-1">
            {actions}
          </div>
        )}
      </div>
      {children}
    </header>
  );
}

export function Properties({
  items,
}: {
  items: ({ label: string; value: ReactNode; mono?: boolean } | false)[];
}) {
  return (
    <dl className="sl-props">
      {items.filter(Boolean).map((item) => {
        const { label, value, mono } = item as {
          label: string;
          value: ReactNode;
          mono?: boolean;
        };
        return (
          <div key={label}>
            <dt>{label}</dt>
            <dd className={mono ? "sl-mono" : undefined}>{value}</dd>
          </div>
        );
      })}
    </dl>
  );
}

export function Tabs<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: T; label: string; count?: number }[];
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="sl-tabs" role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={tab.id === active}
          className="sl-tab"
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
          {tab.count != null && <Badge>{tab.count}</Badge>}
        </button>
      ))}
    </div>
  );
}

/** A collapsible sidebar pane, styled like the workbench's view sections. */
export function Pane({
  title,
  children,
  defaultOpen = true,
  actions,
}: {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
  actions?: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="sl-pane">
      <div className="flex items-center">
        <button
          type="button"
          className="sl-pane-header"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <Icon name={open ? "chevron-down" : "chevron-right"} />
          <span className="truncate">{title}</span>
        </button>
        {actions && open && (
          <div className="flex items-center pr-2 shrink-0">{actions}</div>
        )}
      </div>
      {open && <div className="sl-pane-body">{children}</div>}
    </section>
  );
}

/** A titled block inside a document page. */
export function Section({
  title,
  count,
  actions,
  children,
  className,
}: {
  title: string;
  count?: number;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cx("flex flex-col gap-2 min-w-0", className)}>
      <div className="flex items-center justify-between gap-3 min-h-[24px]">
        <h2 className="sl-h2 flex items-center gap-2">
          {title}
          {count != null && <Badge>{count}</Badge>}
        </h2>
        {actions && <div className="flex items-center gap-1">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

/* ── Feedback ─────────────────────────────────────────────────────────── */

const NOTICE_ICON = {
  error: "error",
  warning: "warning",
  success: "pass",
  info: "info",
} as const;

export function Notice({
  tone,
  title,
  children,
  onDismiss,
}: {
  tone: keyof typeof NOTICE_ICON;
  title?: string;
  children?: ReactNode;
  onDismiss?: () => void;
}) {
  const t = useT();
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`sl-notice sl-notice--${tone}`}
    >
      <Icon name={NOTICE_ICON[tone]} />
      <div className="flex-1 min-w-0 flex flex-col gap-0.5 break-words">
        {title && <span className="font-semibold">{title}</span>}
        {children && <div className="whitespace-pre-wrap">{children}</div>}
      </div>
      {onDismiss && (
        <button
          type="button"
          className="sl-icon-btn -my-1 -mr-1"
          aria-label={t("common.dismiss")}
          title={t("common.dismiss")}
          onClick={onDismiss}
        >
          <Icon name="close" />
        </button>
      )}
    </div>
  );
}

/** Success/failure result of an action. */
export function Banner({ ok, children }: { ok: boolean; children: ReactNode }) {
  return <Notice tone={ok ? "success" : "error"}>{children}</Notice>;
}

export function Loading({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 text-vscode-desc p-5">
      <Icon name="loading" spin />
      {label}
    </div>
  );
}

export function EmptyState({
  icon,
  children,
  action,
}: {
  icon: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="sl-empty">
      <Icon name={icon} />
      <div className="max-w-sm">{children}</div>
      {action}
    </div>
  );
}

/* ── Data display ─────────────────────────────────────────────────────── */

export function CopyButton({ text }: { text: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <IconButton
      icon={copied ? "check" : "copy"}
      label={copied ? t("common.copied") : t("common.copy")}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        });
      }}
    />
  );
}

/** A labelled, scrollable code block used to render key/value payloads. */
export function CodeBlock({
  title,
  format,
  text,
  error,
  className,
  maxHeight,
}: {
  title: string;
  format?: string;
  text: string | null;
  error?: string;
  className?: string;
  maxHeight?: number | string;
}) {
  const body = text === null ? "null" : text;
  return (
    <div className={cx("flex flex-col gap-1.5 min-w-0 min-h-0", className)}>
      <div className="flex items-center gap-2 h-6">
        <span className="sl-label">{title}</span>
        {format && <Tag>{format}</Tag>}
        <span className="flex-1" />
        <CopyButton text={body} />
      </div>
      {error && (
        <span className="text-xs" style={{ color: "var(--sl-error)" }}>
          {error}
        </span>
      )}
      <pre
        className={cx("sl-code min-h-0", text === null && "text-vscode-desc")}
        style={{ maxHeight }}
      >
        {body}
      </pre>
    </div>
  );
}

/* ── Split panes ──────────────────────────────────────────────────────── */

/**
 * A user-resizable pane size with a matching sash. `axis` is the drag
 * direction; `reverse` flips it for panes anchored to the right/bottom edge.
 */
export function useSplit({
  initial,
  min,
  max,
  axis,
  reverse = false,
}: {
  initial: number;
  min: number;
  max: number;
  axis: "x" | "y";
  reverse?: boolean;
}) {
  const [size, setSize] = useState(initial);
  const [dragging, setDragging] = useState(false);
  const start = useRef({ pos: 0, size: initial });
  const clamp = useCallback(
    (v: number) => Math.min(max, Math.max(min, v)),
    [min, max]
  );
  const sign = reverse ? -1 : 1;

  const sashProps = {
    role: "separator" as const,
    tabIndex: 0,
    "aria-orientation": (axis === "x" ? "vertical" : "horizontal") as
      | "vertical"
      | "horizontal",
    "aria-valuenow": Math.round(size),
    "aria-valuemin": min,
    "aria-valuemax": max,
    "data-dragging": dragging,
    className: `sl-sash sl-sash--${axis === "x" ? "v" : "h"}`,
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      start.current = { pos: axis === "x" ? e.clientX : e.clientY, size };
      setDragging(true);
      e.currentTarget.setPointerCapture(e.pointerId);
      e.preventDefault();
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      if (!dragging) {
        return;
      }
      const pos = axis === "x" ? e.clientX : e.clientY;
      setSize(clamp(start.current.size + (pos - start.current.pos) * sign));
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      setDragging(false);
      e.currentTarget.releasePointerCapture(e.pointerId);
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
      const grow = axis === "x" ? "ArrowRight" : "ArrowDown";
      const shrink = axis === "x" ? "ArrowLeft" : "ArrowUp";
      if (e.key === grow || e.key === shrink) {
        e.preventDefault();
        const delta = (e.key === grow ? 16 : -16) * sign;
        setSize((s) => clamp(s + delta));
      }
    },
  };
  return { size, sashProps };
}

export function Sash(props: ReturnType<typeof useSplit>["sashProps"]) {
  return <div {...props} />;
}
