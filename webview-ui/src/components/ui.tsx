/**
 * Small, theme-aware primitives shared across screens. Colors come from the
 * VS Code CSS variables bridged in tailwind.config.js.
 */
import type { ReactNode } from "react";
import type { ConnectionStatus } from "../../../shared/cluster";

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
  "bg-vscode-input-bg text-vscode-input-fg border border-vscode-input-border rounded px-3 py-1.5 text-sm outline-none focus:border-vscode-accent";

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

const STATUS_META: Record<ConnectionStatus, { label: string; color: string }> =
  {
    connected: { label: "Bağlı", color: "var(--vscode-charts-green)" },
    connecting: { label: "Bağlanıyor", color: "var(--vscode-charts-yellow)" },
    disconnected: {
      label: "Bağlı değil",
      color: "var(--vscode-descriptionForeground)",
    },
    error: { label: "Hata", color: "var(--vscode-errorForeground)" },
  };

export function StatusBadge({ status }: { status: ConnectionStatus }) {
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
      {meta.label}
    </span>
  );
}

export function Card({
  title,
  value,
}: {
  title: string;
  value: ReactNode;
}) {
  return (
    <div className="border border-vscode-border rounded-lg p-4 flex flex-col gap-1">
      <span className="text-[11px] uppercase tracking-wide text-vscode-desc">
        {title}
      </span>
      <span className="text-lg font-semibold text-vscode-fg break-all">
        {value}
      </span>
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
