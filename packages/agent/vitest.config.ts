import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { server: { deps: { inline: ["@effect/vitest", "@opencoredev/sandbox-sdk"] } } },
});
