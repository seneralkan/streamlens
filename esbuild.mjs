import esbuild from "esbuild";
import { readFileSync } from "fs";

const watch = process.argv.includes("--watch");

/** @type {import('esbuild').BuildOptions} */
const options = {
  entryPoints: { extension: "src/extension.ts", mcp: "src/agent/mcpShim.ts" },
  bundle: true,
  outdir: "dist",
  platform: "node",
  format: "cjs",
  target: "node18",
  sourcemap: true,
  minify: !watch,
  external: ["vscode"],
  logLevel: "info",
};

// Headless CLI: same services, with `vscode` swapped for the l10n stub.
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const cli = {
  ...options,
  entryPoints: { cli: "src/cli/main.ts" },
  external: [],
  alias: { vscode: "./src/cli/vscode-stub.ts" },
  define: { __VERSION__: JSON.stringify(pkg.version) },
  banner: { js: "#!/usr/bin/env node" },
};

if (watch) {
  await (await esbuild.context(cli)).watch();
  const ctx = await esbuild.context(options);
  await ctx.watch();
  console.log("[esbuild] watching extension host...");
} else {
  await Promise.all([esbuild.build(options), esbuild.build(cli)]);
  console.log("[esbuild] extension host built.");
}
