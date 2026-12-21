import { build } from "esbuild";

await build({
  entryPoints: ["src/main.ts"],
  outfile: "dist/kael.js",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  packages: "external",
  alias: { "@kael/agent": "../agent/src/index.ts" },
  logLevel: "warning",
});
