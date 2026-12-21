import { describe, expect, it } from "vitest";

import { BUILT_IN_DEFAULTS, ConfigError, initialConfig, parseConfig, resolveReagents, type KaelConfig } from "./config";

const config = (text: string): KaelConfig => {
  const parsed = parseConfig(text, "kael.toml");
  return {
    files: ["kael.toml"],
    defaults: { ...BUILT_IN_DEFAULTS, ...parsed.defaults },
    spells: new Map(parsed.spells.map((spell) => [spell.name, spell])),
    mcp: new Map(parsed.mcp.map((server) => [server.name, server])),
  };
};

describe("parseConfig", () => {
  it("reads the file kael init writes", () => {
    const parsed = parseConfig(initialConfig(), "kael.toml");
    expect(parsed.defaults).toEqual({ model: BUILT_IN_DEFAULTS.model, sandbox: "docker", tools: ["core"] });
    expect(parsed.spells.map((spell) => spell.name)).toEqual(["review"]);
    expect(parsed.mcp).toEqual([]);
  });

  it("reads spells and MCP servers", () => {
    const parsed = parseConfig(`
[spells.fix-tests]
model = "openai/gpt-6.1"
tools = ["core", "github"]
context_tokens = 32000
instructions = "Fix the failing tests."

[tools.mcp.github]
command = "github-mcp-server"
args = ["stdio"]
`, "kael.toml");
    expect(parsed.spells[0]).toMatchObject({ name: "fix-tests", model: "openai/gpt-6.1", tools: ["core", "github"], contextTokens: 32000 });
    expect(parsed.mcp[0]).toMatchObject({ name: "github", command: "github-mcp-server", args: ["stdio"] });
  });

  it("names the key at fault", () => {
    expect(() => parseConfig(`[defaults]\nmodel = "claude"`, "kael.toml")).toThrow(/\[defaults\]\.model must be written provider\/model/);
    expect(() => parseConfig(`[defaults]\nmodle = "a/b"`, "kael.toml")).toThrow(/unknown keys: modle/);
    expect(() => parseConfig(`[spells.Bad_Name]`, "kael.toml")).toThrow(ConfigError);
    expect(() => parseConfig(`[tools.mcp.x]\ncommand = "a"\nurl = "https://b"`, "kael.toml")).toThrow(/exactly one of command/);
    expect(() => parseConfig(`not toml =`, "kael.toml")).toThrow(/not valid TOML/);
  });
});

describe("resolveReagents", () => {
  it("prefers flags, then the spell, then the defaults", () => {
    const loaded = config(`
[defaults]
model = "anthropic/claude-opus-5-5"
sandbox = "e2b"

[spells.review]
tools = ["core.read"]
`);
    const spell = loaded.spells.get("review");
    expect(resolveReagents(loaded, spell, {})).toEqual({ model: "anthropic/claude-opus-5-5", sandbox: "e2b", tools: ["core.read"] });
    expect(resolveReagents(loaded, spell, { sandbox: "docker" })).toMatchObject({ sandbox: "docker", tools: ["core.read"] });
    expect(resolveReagents(loaded, undefined, {})).toMatchObject({ tools: ["core"] });
  });
});
