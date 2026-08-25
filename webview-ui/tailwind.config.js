/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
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
        },
      },
      fontFamily: {
        vscode: "var(--vscode-font-family)",
      },
    },
  },
  plugins: [],
};
