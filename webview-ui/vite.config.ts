import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Freeze output filenames so the extension host can build predictable webview
// URIs (assets/index.js, assets/index.css) regardless of content hashing.
export default defineConfig({
  plugins: [react()],
  // Relative asset URLs: the codicon font is referenced from index.css and must
  // resolve next to it under the webview's vscode-resource origin.
  base: "./",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      output: {
        entryFileNames: "assets/[name].js",
        chunkFileNames: "assets/[name].js",
        assetFileNames: "assets/[name].[ext]",
      },
    },
  },
});
