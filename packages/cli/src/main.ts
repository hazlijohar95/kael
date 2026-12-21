import { existsSync, appendFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parseArgs, type ParseArgsConfig } from "node:util";

import { Effect } from "effect";
import { stringify } from "smol-toml";

import packageJson from "../package.json" with { type: "json" };
import {
  CONFIG_FILE,
  ConfigError,
  findProjectConfig,
  initialConfig,
  loadConfig,
  parseConfig,
  resolveReagents,
  type KaelConfig,
  type Reagents,
} from "./config";
import { MODEL_PROVIDERS, modelKeyStatus, ollamaStatus, parseModelId, ReagentError, resolveModel, type ModelProvider } from "./models";
import { bringBackBranch, hostRepo, RepoError, sendRepository } from "./repo";
import { connectVessel, SANDBOXES, sandboxKind, startVessel, type Vessel } from "./sandboxes";
import { deleteInvocation, InvocationNotFound, listInvocations, loadInvocation, newInvocationId, saveInvocation, type Invocation } from "./store";
import { createTerminal, style } from "./terminal";
import { BUILT_IN_TOOLS, chooseTools, openMcpTools } from "./tools";
import { runTurn } from "./turn";

class UsageError extends Error {
  override readonly name = "UsageError";
}

const EXIT = { ok: 0, turnFailed: 1, usage: 2, reagent: 3, interrupted: 130 } as const;

const HELP = `Kael: run AI agents with any model, any sandbox and any tools.

Usage: kael <command> [options]

Agents
  invoke [spell] [prompt]   Start an agent and give it a prompt
  send <id> <prompt>        Send an invocation (a running agent) its next prompt
  ls                        List invocations
  dispel <id>               End an invocation and delete its vessel (alias: rm)

Templates
  grimoire                  List spells (agent templates)
  grimoire new <name>       Add a spell to kael.toml

Setup
  init                      Create kael.toml with a default model, sandbox and tools
  reagents                  List models, sandboxes and tools, and check each is ready

Options for every command
  --config <path>           Use this kael.toml instead of the nearest one
  --json                    Machine-readable output
  -v, --verbose             Show the model's reasoning summaries
  -h, --help                Show help for a command
  --version                 Print the version

Docs: https://kael.computer/docs`;

const COMMAND_HELP: Record<string, string> = {
  invoke: `Start an agent and give it a prompt.

Kael binds three reagents (a model, a sandbox and tools), starts a vessel
(a sandbox instance) with a copy of this repository's HEAD, and runs the
agent there until it replies. The agent works on branch kael/<id>, which
Kael copies back into this repository after every turn. Uncommitted local
changes are not sent.

Usage: kael invoke [spell] [prompt] [options]

Arguments
  spell                  A spell (agent template) from 'kael grimoire'
  prompt                 What the agent should do. Read from stdin when omitted.

Options
  -m, --model <id>       Model as provider/model, e.g. anthropic/claude-opus-5-5
  -s, --sandbox <name>   Sandbox: ${Object.keys(SANDBOXES).join(", ")}
  -t, --tools <list>     Comma-separated tool sets and MCP servers, e.g. core,github
  -r, --reasoning <lvl>  Reasoning effort: none, low, medium, high, xhigh, max

Examples
  kael invoke "fix the failing test in src/date.ts"
  kael invoke review
  kael invoke -m ollama/qwen3 -t core.read "explain how auth works"

Press Ctrl-C to stop the turn. The vessel keeps running for 'kael send'.`,
  send: `Send an invocation (a running agent) its next prompt.

The agent continues in the same vessel with the whole conversation so far,
and branch kael/<id> is updated again when the turn ends.

Usage: kael send <id> [prompt] [-r <level>]`,
  ls: `List invocations: running agents and their vessels (sandbox instances).

Usage: kael ls [--json]`,
  dispel: `End an invocation and delete its vessel (the sandbox instance it ran in).

Uncommitted work in the vessel is lost. Branch kael/<id> in this repository is kept.

Usage: kael dispel <id>...`,
  grimoire: `List spells: named agent templates with their own model, sandbox,
tools and instructions. Spells come from ~/.config/kael/kael.toml and the
nearest kael.toml; a project spell replaces a user spell of the same name.

Usage: kael grimoire [--json]
       kael grimoire new <name> [-d <description>] [-m <model>] [-s <sandbox>]
                                [-t <tools>] [-i <instructions>]`,
  init: `Create kael.toml at the repository root (or here, outside a repository)
with a default model, sandbox and tools, and an example spell.

Usage: kael init`,
  reagents: `List the models, sandboxes and tools Kael can use, and check each one:
API keys for models, credentials for sandboxes, and that every MCP server
in kael.toml starts.

Usage: kael reagents [--json]`,
};

const GLOBAL_OPTIONS = {
  config: { type: "string" },
  json: { type: "boolean" },
  verbose: { type: "boolean", short: "v" },
  help: { type: "boolean", short: "h" },
  version: { type: "boolean" },
} as const satisfies ParseArgsConfig["options"];

const REAGENT_OPTIONS = {
  model: { type: "string", short: "m" },
  sandbox: { type: "string", short: "s" },
  tools: { type: "string", short: "t" },
  reasoning: { type: "string", short: "r" },
} as const satisfies ParseArgsConfig["options"];

const SPELL_OPTIONS = {
  ...REAGENT_OPTIONS,
  description: { type: "string", short: "d" },
  instructions: { type: "string", short: "i" },
} as const satisfies ParseArgsConfig["options"];

const REASONING = ["none", "low", "medium", "high", "xhigh", "max"] as const;
type Reasoning = (typeof REASONING)[number];

function parseReasoning(value: string | undefined): Reasoning | undefined {
  if (value === undefined) return undefined;
  const found = REASONING.find((level) => level === value);
  if (!found) throw new UsageError(`--reasoning must be one of: ${REASONING.join(", ")}.`);
  return found;
}

const toolList = (value: string | undefined) =>
  value === undefined ? undefined : value.split(",").map((item) => item.trim()).filter(Boolean);

async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return "";
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

function printJson(value: unknown) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function shortTime(iso: string) {
  return iso.replace("T", " ").slice(0, 16);
}

function table(rows: readonly (readonly string[])[]) {
  const widths = rows[0]!.map((_, column) => Math.max(...rows.map((row) => row[column]!.length)));
  return rows.map((row) => row.map((cell, column) => cell.padEnd(widths[column]!)).join("  ").trimEnd()).join("\n");
}

function vesselWorkDir(repoRoot: string) {
  const name = basename(repoRoot).replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[.-]+/, "") || "repo";
  return `/workspace/${name}`;
}

async function runAndSave(options: {
  readonly invocation: Invocation;
  readonly vessel: Vessel;
  readonly config: KaelConfig;
  readonly prompt: string;
  readonly reasoning: Reasoning | undefined;
  readonly verbose: boolean;
  readonly json: boolean;
}): Promise<number> {
  const { invocation, vessel, config } = options;
  const terminal = createTerminal({ verbose: options.verbose, json: options.json });
  const choice = chooseTools(invocation.tools, config.mcp);
  const model = resolveModel({
    id: invocation.model,
    reasoning: options.reasoning,
    contextTokens: invocation.contextTokens,
    cacheKey: invocation.id,
  });
  const mcp = await openMcpTools(choice.mcp);
  const stopping = new AbortController();
  const onInterrupt = () => {
    if (stopping.signal.aborted) process.exit(EXIT.interrupted);
    stopping.abort();
  };
  process.on("SIGINT", onInterrupt);
  try {
    const result = await Effect.runPromise(runTurn({
      vessel,
      workDir: invocation.workDir,
      branch: invocation.branch,
      artifactsDir: `${invocation.workDir}/.kael/artifacts/${invocation.id}`,
      model,
      access: choice.access,
      mcp,
      rules: invocation.instructions,
      history: invocation.messages,
      prompt: options.prompt,
      terminal,
      stopSignal: stopping.signal,
    }));
    const turns = invocation.turns + 1;
    saveInvocation({ ...invocation, messages: result.messages, turns, updatedAt: new Date().toISOString() });
    const back = await bringBackBranch({
      sandbox: vessel.sandbox,
      repoRoot: invocation.repoRoot,
      workDir: invocation.workDir,
      branch: invocation.branch,
      turn: turns,
    });
    if (!options.json) {
      const tokens = result.usage ? `${result.usage.inputTokens.toLocaleString()} in, ${result.usage.outputTokens.toLocaleString()} out` : "";
      process.stderr.write(style.dim(`\n· ${invocation.branch} is at ${back.commit.slice(0, 7)}${back.committedLeftovers ? " (Kael committed the agent's uncommitted changes)" : ""}${tokens ? ` · ${tokens} tokens` : ""}\n`));
      process.stderr.write(style.dim(`· continue: kael send ${invocation.id} "…"   review: git diff HEAD...${invocation.branch}   end: kael dispel ${invocation.id}\n`));
    }
    if (result.status === "failed") {
      process.stderr.write(`error: the turn failed: ${result.error}\n`);
      return EXIT.turnFailed;
    }
    return result.status === "stopped" ? EXIT.interrupted : EXIT.ok;
  } finally {
    process.removeListener("SIGINT", onInterrupt);
    await mcp.close();
    await vessel.sandbox.close().catch(() => {});
  }
}

async function promptFrom(words: readonly string[]) {
  const text = words.length > 0 ? words.join(" ") : await readStdin();
  if (!text.trim()) throw new UsageError("Give the agent a prompt, as an argument or on stdin.");
  return text;
}

async function invoke(args: readonly string[]): Promise<number> {
  const { values, positionals } = parseArgs({ args: [...args], options: { ...GLOBAL_OPTIONS, ...REAGENT_OPTIONS }, allowPositionals: true });
  const config = loadConfig({ cwd: process.cwd(), explicitPath: values.config });
  const spell = positionals[0] !== undefined ? config.spells.get(positionals[0]) : undefined;
  const prompt = await promptFrom(spell ? positionals.slice(1) : positionals);
  const overrides: Partial<Reagents> = {
    ...(values.model ? { model: values.model } : {}),
    ...(values.sandbox ? { sandbox: values.sandbox } : {}),
    ...(values.tools ? { tools: toolList(values.tools) ?? [] } : {}),
  };
  const reagents = resolveReagents(config, spell, overrides);
  const reasoning = parseReasoning(values.reasoning);
  parseModelId(reagents.model);
  modelReady(reagents.model);
  chooseTools(reagents.tools, config.mcp);
  sandboxReady(reagents.sandbox);

  const repo = await hostRepo(process.cwd());
  const terminal = createTerminal({ verbose: false, json: values.json ?? false });
  if (repo.dirty) terminal.warn("this repository has uncommitted changes; the agent gets HEAD without them.");
  const id = newInvocationId();
  const branch = `kael/${id}`;
  const workDir = vesselWorkDir(repo.root);
  if (!values.json) {
    process.stderr.write(`${style.bold(`invocation ${id}`)}  ${style.model(reagents.model)}  ${style.sandbox(reagents.sandbox)}  ${style.tools(reagents.tools.join(","))}${spell ? style.dim(`  spell ${spell.name}`) : ""}\n`);
  }
  terminal.status(`starting a ${reagents.sandbox} vessel`);
  const vessel = await startVessel(reagents.sandbox, id);
  const now = new Date().toISOString();
  const invocation: Invocation = {
    id,
    createdAt: now,
    updatedAt: now,
    spell: spell?.name,
    instructions: spell?.instructions,
    model: reagents.model,
    sandbox: reagents.sandbox,
    tools: reagents.tools,
    contextTokens: reagents.contextTokens,
    vesselId: vessel.sandbox.id,
    workDir,
    repoRoot: repo.root,
    branch,
    turns: 0,
    messages: [],
  };
  saveInvocation(invocation);
  try {
    terminal.status("copying the repository into the vessel");
    await sendRepository({ sandbox: vessel.sandbox, repo, workDir, branch });
  } catch (cause) {
    await vessel.sandbox.destroy().catch(() => {});
    deleteInvocation(id);
    throw cause;
  }
  return runAndSave({ invocation, vessel, config, prompt, reasoning, verbose: values.verbose ?? false, json: values.json ?? false });
}

async function send(args: readonly string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: [...args],
    options: { ...GLOBAL_OPTIONS, reasoning: REAGENT_OPTIONS.reasoning },
    allowPositionals: true,
  });
  const [id, ...words] = positionals;
  if (!id) throw new UsageError("Usage: kael send <id> <prompt>");
  const invocation = loadInvocation(id);
  const prompt = await promptFrom(words);
  const config = loadConfig({ cwd: invocation.repoRoot, explicitPath: values.config });
  modelReady(invocation.model);
  const vessel = await connectVessel(invocation.sandbox, invocation.vesselId).catch((cause: unknown) => {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new ReagentError(`Vessel ${invocation.vesselId} for invocation ${invocation.id} is unavailable: ${reason}. Its branch ${invocation.branch} is still in your repository; start a new invocation to continue.`);
  });
  return runAndSave({ invocation, vessel, config, prompt, reasoning: parseReasoning(values.reasoning), verbose: values.verbose ?? false, json: values.json ?? false });
}

function ls(args: readonly string[]): number {
  const { values } = parseArgs({ args: [...args], options: GLOBAL_OPTIONS });
  const invocations = listInvocations();
  if (values.json) {
    printJson(invocations.map(({ messages: _messages, ...rest }) => rest));
    return EXIT.ok;
  }
  if (invocations.length === 0) {
    process.stdout.write("No invocations. Start one with: kael invoke \"<prompt>\"\n");
    return EXIT.ok;
  }
  process.stdout.write(`${table([
    ["ID", "SPELL", "MODEL", "SANDBOX", "TURNS", "BRANCH", "UPDATED"],
    ...invocations.map((item) => [item.id, item.spell ?? "-", item.model, item.sandbox, String(item.turns), item.branch, shortTime(item.updatedAt)]),
  ])}\n`);
  return EXIT.ok;
}

async function dispel(args: readonly string[]): Promise<number> {
  const { positionals } = parseArgs({ args: [...args], options: GLOBAL_OPTIONS, allowPositionals: true });
  if (positionals.length === 0) throw new UsageError("Usage: kael dispel <id>...");
  for (const id of positionals) {
    const invocation = loadInvocation(id);
    const removed = await connectVessel(invocation.sandbox, invocation.vesselId)
      .then(async (vessel) => {
        await vessel.sandbox.destroy();
        return "deleted its vessel";
      })
      .catch((cause: unknown) => `its vessel was already gone or unreachable (${cause instanceof Error ? cause.message : String(cause)})`);
    deleteInvocation(invocation.id);
    process.stdout.write(`Dispelled ${invocation.id}: ${removed}. Branch ${invocation.branch} is kept.\n`);
  }
  return EXIT.ok;
}

function grimoire(args: readonly string[]): number {
  if (args[0] === "new") return grimoireNew(args.slice(1));
  const { values, positionals } = parseArgs({ args: [...args], options: GLOBAL_OPTIONS, allowPositionals: true });
  if (positionals.length > 0) throw new UsageError(`Unknown grimoire command "${positionals[0]}". Try 'kael grimoire new <name>'.`);
  const config = loadConfig({ cwd: process.cwd(), explicitPath: values.config });
  const spells = [...config.spells.values()].sort((a, b) => a.name.localeCompare(b.name));
  if (values.json) {
    printJson(spells.map((spell) => ({ ...spell, reagents: resolveReagents(config, spell, {}) })));
    return EXIT.ok;
  }
  if (spells.length === 0) {
    process.stdout.write("No spells yet. Add one with: kael grimoire new <name>\n");
    return EXIT.ok;
  }
  for (const spell of spells) {
    const reagents = resolveReagents(config, spell, {});
    process.stdout.write(`${style.bold(spell.name)}  ${spell.description ?? ""}\n`);
    process.stdout.write(`  ${style.model(reagents.model)}  ${style.sandbox(reagents.sandbox)}  ${style.tools(reagents.tools.join(","))}  ${style.dim(spell.source)}\n`);
  }
  return EXIT.ok;
}

function grimoireNew(args: readonly string[]): number {
  const { values, positionals } = parseArgs({ args: [...args], options: { ...GLOBAL_OPTIONS, ...SPELL_OPTIONS }, allowPositionals: true });
  const [name] = positionals;
  if (!name || positionals.length > 1) throw new UsageError("Usage: kael grimoire new <name> [options]");
  const path = values.config ?? findProjectConfig(process.cwd());
  if (!path || !existsSync(path)) throw new UsageError(`No ${CONFIG_FILE} here. Run 'kael init' first.`);
  const config = loadConfig({ cwd: process.cwd(), explicitPath: path });
  if (config.spells.get(name)?.source === path) throw new UsageError(`Spell "${name}" already exists in ${path}.`);
  const spell = {
    ...(values.description ? { description: values.description } : {}),
    ...(values.model ? { model: values.model } : {}),
    ...(values.sandbox ? { sandbox: values.sandbox } : {}),
    ...(values.tools ? { tools: toolList(values.tools) } : {}),
    ...(values.instructions ? { instructions: values.instructions } : {}),
  };
  const block = stringify({ spells: { [name]: spell } });
  parseConfig(block, `the new spell "${name}"`);
  if (spell.model) parseModelId(spell.model);
  if (spell.sandbox) sandboxKind(spell.sandbox);
  if (spell.tools) chooseTools(spell.tools, config.mcp);
  appendFileSync(path, `\n${block}`);
  process.stdout.write(`Added spell "${name}" to ${path}. Start it with: kael invoke ${name} "<prompt>"\n`);
  return EXIT.ok;
}

async function init(args: readonly string[]): Promise<number> {
  parseArgs({ args: [...args], options: GLOBAL_OPTIONS });
  const root = await hostRepo(process.cwd()).then((repo) => repo.root, () => process.cwd());
  const path = join(root, CONFIG_FILE);
  if (existsSync(path)) throw new UsageError(`${path} already exists.`);
  writeFileSync(path, initialConfig());
  process.stdout.write(`Created ${path}. Check your reagents with: kael reagents\n`);
  return EXIT.ok;
}

function modelReady(id: string) {
  const { provider } = parseModelId(id);
  const status = modelKeyStatus(provider);
  if (!status.ready) throw new ReagentError(`Model "${id}" is unavailable: ${status.detail}.`);
}

function sandboxReady(name: string) {
  const status = sandboxKind(name).credentials();
  if (!status.ready) throw new ReagentError(`Sandbox "${name}" is unavailable: ${status.detail}.`);
}

async function reagentsCommand(args: readonly string[]): Promise<number> {
  const { values } = parseArgs({ args: [...args], options: GLOBAL_OPTIONS });
  const config = loadConfig({ cwd: process.cwd(), explicitPath: values.config });
  const providers: ModelProvider[] = ["anthropic", "openai", "ollama"];
  const models = await Promise.all(providers.map(async (provider) => ({
    provider,
    description: MODEL_PROVIDERS[provider].description,
    ...(provider === "ollama" ? await ollamaStatus() : modelKeyStatus(provider)),
  })));
  const sandboxes = Object.entries(SANDBOXES).map(([name, kind]) => ({ name, description: kind.description, ...kind.credentials() }));
  const mcp = await Promise.all([...config.mcp.values()].map(async (server) => {
    try {
      const opened = await openMcpTools([server]);
      const count = opened.counts.get(server.name) ?? 0;
      await opened.close();
      return { name: server.name, ready: true, detail: `${count} tools` };
    } catch (cause) {
      return { name: server.name, ready: false, detail: cause instanceof Error ? cause.message : String(cause) };
    }
  }));
  if (values.json) {
    printJson({ files: config.files, defaults: config.defaults, models, sandboxes, tools: { builtIn: BUILT_IN_TOOLS, mcp } });
    return EXIT.ok;
  }
  const mark = (ready: boolean) => ready ? "✓" : "✗";
  const out = (line = "") => process.stdout.write(`${line}\n`);
  out(`Config: ${config.files.length > 0 ? config.files.join(", ") : `none (built-in defaults; run 'kael init')`}`);
  out(`Defaults: ${style.model(config.defaults.model)}  ${style.sandbox(config.defaults.sandbox)}  ${style.tools(config.defaults.tools.join(","))}`);
  out();
  out(style.model("Models"));
  for (const model of models) out(`  ${mark(model.ready)} ${model.provider.padEnd(10)} ${model.description}; ${model.detail}`);
  out(style.sandbox("Sandboxes"));
  for (const sandbox of sandboxes) out(`  ${mark(sandbox.ready)} ${sandbox.name.padEnd(10)} ${sandbox.description}; ${sandbox.detail}`);
  out(style.tools("Tools"));
  for (const [name, description] of Object.entries(BUILT_IN_TOOLS)) out(`  ✓ ${name.padEnd(10)} ${description}`);
  for (const server of mcp) out(`  ${mark(server.ready)} ${server.name.padEnd(10)} MCP server; ${server.detail}`);
  return EXIT.ok;
}

const COMMANDS: Record<string, (args: readonly string[]) => number | Promise<number>> = {
  invoke,
  send,
  ls,
  dispel,
  rm: dispel,
  grimoire,
  init,
  reagents: reagentsCommand,
};

export async function main(argv: readonly string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (command === undefined || command === "-h" || command === "--help" || command === "help") {
    process.stdout.write(`${HELP}\n`);
    return EXIT.ok;
  }
  if (command === "--version" || command === "-V") {
    process.stdout.write(`${packageJson.version}\n`);
    return EXIT.ok;
  }
  const run = COMMANDS[command];
  if (!run) {
    process.stderr.write(`error: unknown command "${command}". Run 'kael --help' for the list.\n`);
    return EXIT.usage;
  }
  if (rest.includes("--help") || rest.includes("-h")) {
    process.stdout.write(`${COMMAND_HELP[command === "rm" ? "dispel" : command]}\n`);
    return EXIT.ok;
  }
  try {
    return await run(rest);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    process.stderr.write(`error: ${message}\n`);
    if (cause instanceof ReagentError) return EXIT.reagent;
    if (cause instanceof UsageError || cause instanceof ConfigError || cause instanceof InvocationNotFound || cause instanceof RepoError) return EXIT.usage;
    if (cause instanceof TypeError && "code" in cause && typeof cause.code === "string" && cause.code.startsWith("ERR_PARSE_ARGS")) return EXIT.usage;
    return EXIT.turnFailed;
  }
}
