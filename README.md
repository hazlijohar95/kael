<h1><img src="brand/assets/banner.svg" alt="Kael: any model, any sandbox, any tools." width="100%"></h1>

Run a coding agent with any model, in any sandbox, with any tools.

```sh
kael init
kael invoke "fix the failing test in src/date.ts"
git diff HEAD...kael/<id>
```

An agent binds three reagents: a **model**, a **sandbox** and its **tools**. Kael starts a vessel (a sandbox instance), copies your repository's HEAD into it, and runs the agent there. The agent's work comes back as branch `kael/<id>` in your repository after every turn. Your own checkout is never touched.

| Reagent | Choices |
| --- | --- |
| Model | `anthropic/<model>` (`ANTHROPIC_API_KEY`), `openai/<model>` (`OPENAI_API_KEY`), `ollama/<model>` (local, `OLLAMA_HOST`) |
| Sandbox | `docker` (a container on this computer), `e2b` (`E2B_API_KEY`), `daytona` (`DAYTONA_API_KEY`) |
| Tools | `core` (read, run and edit files) or `core.read` (read and run), plus MCP servers you name |

`kael reagents` shows which of these are ready on your machine.

## Commands

```
kael init                    Create kael.toml with a default model, sandbox and tools
kael invoke [spell] [prompt] Start an agent and give it a prompt
kael send <id> <prompt>      Send an invocation (a running agent) its next prompt
kael ls                      List invocations
kael dispel <id>             End an invocation and delete its vessel (alias: rm)
kael grimoire                List spells (agent templates)
kael grimoire new <name>     Add a spell to kael.toml
kael reagents                List models, sandboxes and tools, and check each is ready
```

`kael <command> --help` explains each one. Ctrl-C stops a turn; the vessel keeps running for `kael send` until you `kael dispel` it.

## kael.toml

```toml
[defaults]
model = "anthropic/claude-opus-5-5"
sandbox = "docker"
tools = ["core"]

[spells.review]
description = "Review the current branch and report bugs, without editing"
tools = ["core.read", "github"]
instructions = "Compare this branch with the default branch. Report only bugs you can show."

[tools.mcp.github]
command = "github-mcp-server"
args = ["stdio"]
```

Flags beat the spell, the spell beats `[defaults]`, and a project `kael.toml` beats `~/.config/kael/kael.toml`. `context_tokens` sets a model's context window, which matters for local models.

Things to know:

- **MCP servers run on your computer**, with your permissions and environment, not in the vessel. Only add servers you trust with that.
- **The vessel gets HEAD only.** Commit what the agent should see first; uncommitted changes stay local.
- **`.kael/setup.sh`**, if your repository has one, runs in the vessel before each turn, and again only when it changes. Install dependencies there.
- The agent reads `AGENTS.md` (or `CLAUDE.md`) and skills in `.agents/skills/` or `.claude/skills/`.

## Development

Node 22.22 or later and pnpm 10.

```sh
pnpm install
pnpm check    # types
pnpm test
pnpm --filter @kael/cli build && node packages/cli/bin/kael.js --help
```

| Path | What it holds |
| --- | --- |
| `packages/agent` | The agent loop, its file and shell tools, summaries of long conversations, and sandbox plumbing |
| `packages/cli` | The `kael` command: config, models, sandboxes, MCP tools, invocation records and the repository round trip |

Product vocabulary is fixed in [BRAND_LEXICON.md](BRAND_LEXICON.md).

## License

[Apache-2.0](LICENSE). Kael includes software derived from Autopr under the MIT License; see [NOTICE](NOTICE).
