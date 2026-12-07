const js = require("@eslint/js");
const tseslint = require("@typescript-eslint/eslint-plugin");

module.exports = [
  { ignores: ["dist", "out", "node_modules", "webview-ui"] },
  js.configs.recommended,
  ...tseslint.configs["flat/recommended"],
  { rules: { "@typescript-eslint/no-explicit-any": "warn" } },
];
