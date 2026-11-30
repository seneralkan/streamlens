/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  // Design-system classes are partly composed at runtime (e.g. `sl-dot--${tone}`),
  // so keep every `.sl-*` rule from index.css.
  safelist: [{ pattern: /^sl-/ }],
  theme: {
    extend: {
      // Bridge Tailwind color tokens to VS Code theme CSS variables so the UI
      // automatically adapts to the active color theme.
      colors: {
        vscode: {
          fg: "var(--vscode-foreground)",
          bg: "var(--vscode-editor-background)",
          desc: "var(--vscode-descriptionForeground)",
          border: "var(--vscode-panel-border)",
          accent: "var(--vscode-focusBorder)",
          "btn-bg": "var(--vscode-button-background)",
          "btn-fg": "var(--vscode-button-foreground)",
          "btn-hover": "var(--vscode-button-hoverBackground)",
          "input-bg": "var(--vscode-input-background)",
          "input-fg": "var(--vscode-input-foreground)",
          "input-border": "var(--vscode-input-border)",
          "list-hover": "var(--vscode-list-hoverBackground)",
          error: "var(--vscode-errorForeground)",
          // Role-based semantic tokens. These map to theme variables with
          // graceful fallbacks so component surfaces, separators and states
          // keep adequate (WCAG-friendly) contrast across theme switches,
          // including high-contrast themes via --vscode-contrastBorder.
          surface: "var(--vscode-editor-background)",
          "surface-raised":
            "var(--vscode-editorWidget-background, var(--vscode-sideBar-background, var(--vscode-editor-background)))",
          "surface-hover": "var(--vscode-list-hoverBackground)",
          "border-subtle":
            "var(--vscode-widget-border, var(--vscode-panel-border))",
          "border-strong":
            "var(--vscode-contrastBorder, var(--vscode-widget-border, var(--vscode-panel-border)))",
          "focus-ring": "var(--vscode-focusBorder)",
          success: "var(--vscode-charts-green, var(--vscode-terminal-ansiGreen))",
          warning:
            "var(--vscode-charts-yellow, var(--vscode-editorWarning-foreground))",
          danger: "var(--vscode-errorForeground)",
          "badge-bg": "var(--vscode-badge-background)",
          "badge-fg": "var(--vscode-badge-foreground)",
          "heading-fg":
            "var(--vscode-sideBarSectionHeader-foreground, var(--vscode-foreground))",
        },
      },
      fontFamily: {
        vscode: "var(--vscode-font-family)",
        mono: "var(--vscode-editor-font-family, ui-monospace, Menlo, monospace)",
      },
    },
  },
  plugins: [],
};
