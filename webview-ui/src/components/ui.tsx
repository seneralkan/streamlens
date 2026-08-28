/**
 * Small, theme-aware primitives shared across screens. Colors come from the
 * VS Code CSS variables bridged in tailwind.config.js.
 */
import type { ReactNode } from "react";
import { useRef, useState } from "react";
import type { ConnectionStatus } from "../../../shared/cluster";
import { useT } from "../i18n";

export function Button({
  children,
  onClick,
  variant = "primary",
  disabled,
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary";
  disabled?: boolean;
  type?: "button" | "submit";
}) {
  const base =
    "rounded px-4 py-1.5 text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed";
  const styles =
    variant === "primary"
      ? "bg-vscode-btn-bg text-vscode-btn-fg hover:bg-vscode-btn-hover"
      : "bg-transparent text-vscode-fg border border-vscode-border hover:bg-vscode-list-hover";
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`${base} ${styles}`}
    >
      {children}
    </button>
  );
}

export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-medium text-vscode-fg">{label}</span>
      {children}
      {hint && <span className="text-[11px] text-vscode-desc">{hint}</span>}
    </label>
  );
}

const inputClass =
  "bg-vscode-input-bg text-vscode-input-fg border border-vscode-input-border rounded px-3 py-1.5 text-sm outline-none transition-colors focus:border-vscode-focus-ring focus:ring-1 focus:ring-vscode-focus-ring";

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${inputClass} ${props.className ?? ""}`} />;
}

export function TextArea(
  props: React.TextareaHTMLAttributes<HTMLTextAreaElement>
) {
  return (
    <textarea
      {...props}
      className={`${inputClass} font-mono resize-y ${props.className ?? ""}`}
    />
  );
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} className={`${inputClass} ${props.className ?? ""}`} />
  );
}

const STATUS_META: Record<ConnectionStatus, { labelKey: string; color: string }> =
  {
    connected: { labelKey: "status.connected", color: "var(--vscode-charts-green)" },
    connecting: { labelKey: "status.connecting", color: "var(--vscode-charts-yellow)" },
    disconnected: {
      labelKey: "status.disconnected",
      color: "var(--vscode-descriptionForeground)",
    },
    error: { labelKey: "status.error", color: "var(--vscode-errorForeground)" },
  };

export function StatusBadge({ status }: { status: ConnectionStatus }) {
  const t = useT();
  const meta = STATUS_META[status];
  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-full border"
      style={{ borderColor: meta.color, color: meta.color }}
    >
      <span
        className="w-1.5 h-1.5 rounded-full"
        style={{ backgroundColor: meta.color }}
      />
      {t(meta.labelKey)}
    </span>
  );
}

export function Card({
  title,
  value,
  icon,
  accent,
}: {
  title: string;
  value: ReactNode;
  icon?: ReactNode;
  accent?: string;
}) {
  return (
    <div className="relative overflow-hidden border border-vscode-border-strong bg-vscode-surface-raised rounded-lg p-4 flex flex-col gap-1.5">
      {accent && (
        <span
          className="absolute left-0 top-0 h-full w-1"
          style={{ backgroundColor: accent }}
        />
      )}
      <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-vscode-desc font-medium">
        {icon && <span className="opacity-80">{icon}</span>}
        {title}
      </span>
      <span className="text-lg font-semibold text-vscode-heading-fg break-all leading-tight">
        {value}
      </span>
    </div>
  );
}

/** A compact key/value metadata chip used in detail headers. */
export function MetaChip({
  label,
  value,
}: {
  label: string;
  value: ReactNode;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-mono bg-vscode-badge-bg text-vscode-badge-fg">
      <span className="opacity-70">{label}</span>
      <span className="font-semibold">{value}</span>
    </span>
  );
}

/** A small uppercase pill for format/type tags (e.g. STRING, JSON). */
export function TypeBadge({ children }: { children: ReactNode }) {
  return (
    <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-vscode-badge-bg text-vscode-badge-fg">
      {children}
    </span>
  );
}

/** A labelled, scrollable code block used to render key/value payloads. */
export function FieldBlock({
  title,
  format,
  text,
  error,
  className = "",
}: {
  title: string;
  format?: string;
  text: string | null;
  error?: string;
  className?: string;
}) {
  return (
    <div className={`flex flex-col gap-1.5 min-w-0 ${className}`}>
      <div className="flex items-center gap-2">
        <span className="text-xs font-semibold text-vscode-heading-fg">
          {title}
        </span>
        {format && <TypeBadge>{format}</TypeBadge>}
      </div>
      {error && (
        <span className="text-[11px] text-vscode-danger">{error}</span>
      )}
      <pre className="text-xs font-mono bg-vscode-surface border border-vscode-border-subtle rounded-md p-2.5 m-0 whitespace-pre-wrap break-all max-h-56 overflow-auto">
        {text === null ? "null" : text}
      </pre>
    </div>
  );
}

export function Banner({
  ok,
  children,
}: {
  ok: boolean;
  children: ReactNode;
}) {
  const color = ok
    ? "var(--vscode-charts-green)"
    : "var(--vscode-errorForeground)";
  return (
    <div
      className="text-sm rounded px-3 py-2 border flex items-center gap-2"
      style={{ borderColor: color, color }}
    >
      <span
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: color }}
      />
      <span className="break-words">{children}</span>
    </div>
  );
}

/**
 * A collapsible, visually separated content section. Provides strong surface
 * and border separation (semantic tokens) so grouped form controls stay
 * legible across theme switches. Optionally the body can be vertically
 * resizable by the user.
 */
export function Section({
  title,
  description,
  children,
  defaultOpen = true,
  resizable = false,
  dense = false,
  right,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  defaultOpen?: boolean;
  resizable?: boolean;
  dense?: boolean;
  right?: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const headerPad = dense ? "px-3 py-2" : "px-4 py-2.5";
  const bodyPad = dense ? "p-3" : "p-4";
  return (
    <section className="shrink-0 rounded-lg border border-vscode-border-strong bg-vscode-surface-raised overflow-hidden">
      <div className="flex items-center">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className={`flex-1 flex items-center gap-2 ${headerPad} text-left hover:bg-vscode-surface-hover transition-colors outline-none focus-visible:ring-1 focus-visible:ring-vscode-focus-ring`}
        >
          <span
            className={`text-vscode-desc text-[10px] transition-transform ${
              open ? "rotate-90" : ""
            }`}
            aria-hidden="true"
          >
            ▶
          </span>
          <span className="text-sm font-semibold text-vscode-heading-fg">
            {title}
          </span>
          {description && (
            <span className="text-[11px] text-vscode-desc font-normal truncate">
              {description}
            </span>
          )}
        </button>
        {right && <div className="pr-3 shrink-0">{right}</div>}
      </div>
      {open && (
        <div
          className={`border-t border-vscode-border-subtle ${bodyPad} ${
            resizable ? "resize-y overflow-auto min-h-[80px]" : ""
          }`}
        >
          {children}
        </div>
      )}
    </section>
  );
}

/**
 * Provides a user-draggable width with a matching separator handle, used to
 * make configuration sidebars horizontally resizable. Returns the current
 * width plus props to spread on a vertical separator element.
 */
export function useResizableWidth(initial: number, min = 240, max = 640) {
  const [width, setWidth] = useState(initial);
  const dragging = useRef(false);
  const separatorProps = {
    role: "separator" as const,
    "aria-orientation": "vertical" as const,
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      dragging.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      if (!dragging.current) {
        return;
      }
      setWidth((w) => Math.min(max, Math.max(min, w + e.movementX)));
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      dragging.current = false;
      e.currentTarget.releasePointerCapture(e.pointerId);
    },
  };
  return { width, separatorProps };
}

/** The visible drag handle to render between a resizable sidebar and content. */
export function ResizeHandle(
  props: ReturnType<typeof useResizableWidth>["separatorProps"]
) {
  return (
    <div
      {...props}
      className="w-1.5 shrink-0 cursor-col-resize bg-vscode-border-subtle hover:bg-vscode-focus-ring transition-colors"
    />
  );
}

export function Switch({
  checked,
  onChange,
  placeholder,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  placeholder?: string;
}) {
  return (
    <label className="relative inline-flex h-5 w-10 cursor-pointer items-center">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span className="h-5 w-10 rounded-full bg-vscode-border-subtle transition-colors peer-checked:bg-vscode-focus-ring" />
      <span className="absolute left-0.5 h-4 w-4 rounded-full bg-white transition-transform peer-checked:translate-x-5" />
      {placeholder && (
        <span className="absolute left-0.5 top-1/2 -translate-y-1/2 text-[10px] text-vscode-desc">
          {placeholder}
        </span>
      )}
    </label>
  );
}