import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

import { parse } from "smol-toml";

export const CONFIG_FILE = "kael.toml";

export const BUILT_IN_DEFAULTS = {
  model: "anthropic/claude-opus-5-5",
  sandbox: "docker",
  tools: ["core"],
} as const;

export interface Reagents {
  readonly model: string;
  readonly sandbox: string;
  readonly tools: readonly string[];
  readonly contextTokens?: number | undefined;
}

export interface Spell extends Partial<Reagents> {
  readonly name: string;
  readonly description?: string | undefined;
  readonly instructions?: string | undefined;
  readonly source: string;
}

export interface McpServer {
  readonly name: string;
  readonly command?: string | undefined;
  readonly args?: readonly string[] | undefined;
  readonly env?: Readonly<Record<string, string>> | undefined;
  readonly url?: string | undefined;
  readonly headers?: Readonly<Record<string, string>> | undefined;
}

export interface KaelConfig {
  readonly files: readonly string[];
  readonly defaults: Reagents;
  readonly spells: ReadonlyMap<string, Spell>;
  readonly mcp: ReadonlyMap<string, McpServer>;
}

export class ConfigError extends Error {
  override readonly name = "ConfigError";
}

export function configHome() {
  const base = process.env.XDG_CONFIG_HOME?.trim() || join(homedir(), ".config");
  return join(base, "kael");
}

export function dataHome() {
  const base = process.env.XDG_DATA_HOME?.trim() || join(homedir(), ".local", "share");
  return join(base, "kael");
}

export function userConfigPath() {
  return join(configHome(), CONFIG_FILE);
}

export function findProjectConfig(from: string): string | undefined {
  let dir = resolve(from);
  for (;;) {
    const candidate = join(dir, CONFIG_FILE);
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

type Table = Record<string, unknown>;

const isTable = (value: unknown): value is Table =>
  typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Date);

const SPELL_NAME = /^[a-z0-9][a-z0-9-]{0,62}$/;
const MCP_NAME = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,31}$/;

function optionalString(table: Table, key: string, where: string): string | undefined {
  const value = table[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !value.trim()) throw new ConfigError(`${where}.${key} must be a non-empty string.`);
  return value.trim();
}

function optionalStrings(table: Table, key: string, where: string): string[] | undefined {
  const value = table[key];
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string" || !item.trim())) {
    throw new ConfigError(`${where}.${key} must be a list of non-empty strings.`);
  }
  return value.map((item: string) => item.trim());
}

function optionalStringMap(table: Table, key: string, where: string): Record<string, string> | undefined {
  const value = table[key];
  if (value === undefined) return undefined;
  if (!isTable(value) || Object.values(value).some((item) => typeof item !== "string")) {
    throw new ConfigError(`${where}.${key} must be a table of strings.`);
  }
  return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, String(item)]));
}

function optionalTokens(table: Table, key: string, where: string): number | undefined {
  const value = table[key];
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1_000) {
    throw new ConfigError(`${where}.${key} must be a whole number of tokens, at least 1000.`);
  }
  return value;
}

function reagents(table: Table, where: string): Partial<Reagents> {
  const model = optionalString(table, "model", where);
  if (model !== undefined && !model.includes("/")) {
    throw new ConfigError(`${where}.model must be written provider/model, such as anthropic/claude-opus-5-5.`);
  }
  const sandbox = optionalString(table, "sandbox", where);
  const tools = optionalStrings(table, "tools", where);
  const contextTokens = optionalTokens(table, "context_tokens", where);
  return {
    ...(model ? { model } : {}),
    ...(sandbox ? { sandbox } : {}),
    ...(tools ? { tools } : {}),
    ...(contextTokens ? { contextTokens } : {}),
  };
}

const KNOWN_KEYS: Record<string, ReadonlySet<string>> = {
  root: new Set(["defaults", "spells", "tools"]),
  reagents: new Set(["model", "sandbox", "tools", "context_tokens"]),
  spell: new Set(["model", "sandbox", "tools", "context_tokens", "description", "instructions"]),
  mcp: new Set(["command", "args", "env", "url", "headers"]),
};

function rejectUnknown(table: Table, known: ReadonlySet<string>, where: string) {
  const unknown = Object.keys(table).filter((key) => !known.has(key));
  if (unknown.length > 0) throw new ConfigError(`${where} has unknown keys: ${unknown.join(", ")}.`);
}

export interface ParsedFile {
  readonly defaults: Partial<Reagents>;
  readonly spells: Spell[];
  readonly mcp: McpServer[];
}

export function parseConfig(text: string, source: string): ParsedFile {
  let root: Table;
  try {
    root = parse(text);
  } catch (cause) {
    throw new ConfigError(`${source} is not valid TOML: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
  rejectUnknown(root, KNOWN_KEYS.root!, source);

  const defaultsTable = root.defaults ?? {};
  if (!isTable(defaultsTable)) throw new ConfigError(`${source}: [defaults] must be a table.`);
  rejectUnknown(defaultsTable, KNOWN_KEYS.reagents!, `${source} [defaults]`);

  const spellsTable = root.spells ?? {};
  if (!isTable(spellsTable)) throw new ConfigError(`${source}: [spells] must be a table of spells.`);
  const spells = Object.entries(spellsTable).map(([name, value]): Spell => {
    const where = `${source} [spells.${name}]`;
    if (!SPELL_NAME.test(name)) throw new ConfigError(`${where}: spell names use lowercase letters, digits and dashes.`);
    if (!isTable(value)) throw new ConfigError(`${where} must be a table.`);
    rejectUnknown(value, KNOWN_KEYS.spell!, where);
    return {
      name,
      source,
      ...reagents(value, where),
      description: optionalString(value, "description", where),
      instructions: optionalString(value, "instructions", where),
    };
  });

  const toolsTable = root.tools ?? {};
  if (!isTable(toolsTable)) throw new ConfigError(`${source}: [tools] must be a table.`);
  rejectUnknown(toolsTable, new Set(["mcp"]), `${source} [tools]`);
  const mcpTable = toolsTable.mcp ?? {};
  if (!isTable(mcpTable)) throw new ConfigError(`${source}: [tools.mcp] must be a table of MCP servers.`);
  const mcp = Object.entries(mcpTable).map(([name, value]): McpServer => {
    const where = `${source} [tools.mcp.${name}]`;
    if (!MCP_NAME.test(name)) throw new ConfigError(`${where}: MCP server names use letters, digits, - and _, up to 32 characters.`);
    if (!isTable(value)) throw new ConfigError(`${where} must be a table.`);
    rejectUnknown(value, KNOWN_KEYS.mcp!, where);
    const command = optionalString(value, "command", where);
    const url = optionalString(value, "url", where);
    if ((command === undefined) === (url === undefined)) {
      throw new ConfigError(`${where} needs exactly one of command (a local server) or url (a remote server).`);
    }
    return {
      name,
      command,
      args: optionalStrings(value, "args", where),
      env: optionalStringMap(value, "env", where),
      url,
      headers: optionalStringMap(value, "headers", where),
    };
  });

  return { defaults: reagents(defaultsTable, `${source} [defaults]`), spells, mcp };
}

function readConfigFile(path: string): ParsedFile | undefined {
  if (!existsSync(path)) return undefined;
  return parseConfig(readFileSync(path, "utf8"), path);
}

export function loadConfig(options: { cwd: string; explicitPath?: string | undefined }): KaelConfig {
  const userPath = userConfigPath();
  const projectPath = options.explicitPath ? resolve(options.explicitPath) : findProjectConfig(options.cwd);
  if (options.explicitPath && !existsSync(projectPath!)) throw new ConfigError(`No config file at ${projectPath}.`);
  const layers = [readConfigFile(userPath), projectPath && projectPath !== userPath ? readConfigFile(projectPath) : undefined]
    .filter((layer): layer is ParsedFile => layer !== undefined);
  const files = [userPath, projectPath].filter((path): path is string => path !== undefined && existsSync(path));

  let defaults: Reagents = { ...BUILT_IN_DEFAULTS };
  const spells = new Map<string, Spell>();
  const mcp = new Map<string, McpServer>();
  for (const layer of layers) {
    defaults = { ...defaults, ...layer.defaults };
    for (const spell of layer.spells) spells.set(spell.name, spell);
    for (const server of layer.mcp) mcp.set(server.name, server);
  }
  return { files, defaults, spells, mcp };
}

export function resolveReagents(config: KaelConfig, spell: Spell | undefined, overrides: Partial<Reagents>): Reagents {
  const pick = <K extends keyof Reagents>(key: K): Reagents[K] => overrides[key] ?? spell?.[key] ?? config.defaults[key];
  const contextTokens = pick("contextTokens");
  return {
    model: pick("model"),
    sandbox: pick("sandbox"),
    tools: pick("tools"),
    ...(contextTokens ? { contextTokens } : {}),
  };
}

export function initialConfig() {
  return `# Kael config: https://kael.computer/docs/config
# An agent binds three reagents: a model, a sandbox and tools.

[defaults]
# The model, written provider/model. Providers: anthropic, openai, ollama.
model = "${BUILT_IN_DEFAULTS.model}"
# The sandbox the agent's tools run in: docker, e2b, daytona, modal, vercel, microsandbox.
sandbox = "${BUILT_IN_DEFAULTS.sandbox}"
# Tool sets: core (read, run and edit files) or core.read (read and run, no edits),
# plus the name of any MCP server below.
tools = ["core"]

# Spells are reusable agent templates. Start one with: kael invoke review
[spells.review]
description = "Review the current branch and report bugs, without editing"
tools = ["core.read"]
instructions = "Compare this branch with the default branch. Report only bugs you can show, with file and line."

# MCP servers run on your computer with your permissions, not in the sandbox.
# A local server inherits your environment, so keep tokens out of this file.
# [tools.mcp.github]
# command = "github-mcp-server"
# args = ["stdio"]
`;
}
