import esbuild from "esbuild";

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

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  console.log("[esbuild] watching extension host...");
} else {
  await esbuild.build(options);
  console.log("[esbuild] extension host built.");
}
