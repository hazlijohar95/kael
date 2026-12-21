import { describe, expect, it } from "vitest";

import type { McpServer } from "./config";
import { chooseTools } from "./tools";

const servers = new Map<string, McpServer>([["github", { name: "github", command: "github-mcp-server" }]]);

describe("chooseTools", () => {
  it("maps core to edit access and core.read to read access", () => {
    expect(chooseTools(["core"], servers)).toEqual({ access: "write", mcp: [] });
    expect(chooseTools(["core.read", "github"], servers)).toMatchObject({ access: "read", mcp: [{ name: "github" }] });
  });

  it("needs exactly one built-in set and known MCP servers", () => {
    expect(() => chooseTools(["github"], servers)).toThrow(/exactly one of core or core.read/);
    expect(() => chooseTools(["core", "core.read"], servers)).toThrow(/exactly one/);
    expect(() => chooseTools(["core", "slack"], servers)).toThrow(/"slack" is neither/);
  });
});
