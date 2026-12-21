# Kael brand lexicon

Kael ([kael.computer](https://kael.computer)) is an open-source agent orchestrator. You bind three reagents (a model, a sandbox and a set of tools) and invoke an agent from them. Any model, any sandbox, any tools: nothing in Kael assumes a vendor.

This file is the source of truth for product vocabulary. Every agent session and every contributor uses these terms, with these meanings, in the CLI, the SDK, the UI, the docs and error messages. Change a term here first, in its own pull request, before using it anywhere else.

## The rule that overrides the metaphor

The metaphor is a naming scheme, not a puzzle. A reader who has never seen this file must still know what a command does.

1. **Pair every term with its plain meaning.** The first use of a lexicon term in any `--help` text, doc page, UI screen or error message is followed by what it is in ordinary words: "Vessel (the sandbox your agent runs in)".
2. **Errors state the plain fact first.** `Vessel failed to start: Docker is not running (cannot reach /var/run/docker.sock)`, never `The vessel could not be summoned`.
3. **Never theme an industry term.** Model, sandbox, tool, MCP server, turn, prompt, branch, pull request, skill, API key, fork and diff keep their ordinary names. Skills keep the name because they follow the open Agent Skills format, and renaming them would break that.
4. **One word per concept.** No synonyms, no flourishes ("conjure", "cast", "ritual", "mana") outside this table.

## Terms

| Term | What it is | Plain form for help text |
| --- | --- | --- |
| **Kael** | The product, the CLI binary (`kael`) and the npm scope (`@kael/*`). | — |
| **Reagent** | One of the three inputs every invocation binds: the **model**, the **sandbox** and the **tools**. Used for the set, never for one input alone ("its model", not "its first reagent"). | model, sandbox and tools |
| Model (reagent) | A provider and model id, written `provider/model`: `anthropic/claude-opus-5-5`, `openai/<model>`, `ollama/<model>`. | model |
| Sandbox (reagent) | The backend that runs the agent's commands: `docker`, `e2b`, `daytona`. Backed by `@opencoredev/sandbox-sdk`, so more providers are a few lines each. | sandbox |
| Tools (reagent) | One built-in set (`core`: read, run and edit; `core.read`: read and run) plus any MCP servers named in `[tools.mcp]`. | tools |
| **invoke** | Start an agent from a model, sandbox and tools, and give it its first prompt. Continuing an agent is **send**. | start an agent |
| **Invocation** | One agent with its reagents bound: a conversation, a vessel, and branch `kael/<id>`. It persists across turns. | agent |
| Turn | One run of the agent loop, from a prompt to the agent's reply. Not themed. | turn |
| **Vessel** | The running sandbox instance an invocation's tools execute in. A sandbox is the backend; a vessel is one live instance of it. | sandbox instance |
| **dispel** | End an invocation and delete its vessel. Its branch stays. | delete |
| **Spell** | A named, reusable invocation config: reagents and instructions. `kael invoke <spell>` starts an invocation from it. | agent template |
| **Grimoire** | The collection of spells Kael can see: `[spells]` in `~/.config/kael/kael.toml` and in the nearest `kael.toml`. | template library |
| **summon** / **summon** (noun) | An invocation started by another invocation, reporting only to it. Not built yet. | sub-agent |
| **Archon** | A long-lived invocation that summons others into its circle, reviews their work, and tells the user only what needs them. Not built yet. | coordinator agent |
| **Circle** | The invocations an Archon runs. Not built yet. | coordinated agents |
| **Orb** | Persistent state attached to an invocation: files and notes that outlive a turn. Not built yet. | memory |

### Not used

These came up and were rejected; do not introduce them.

- **Realm** (use Vessel), **Forge** (use summon; a spell is authored with `kael grimoire new`), **Spellbook** (use Grimoire), **cast** (use invoke).
- **`grimoire.yaml`**: the config file is `kael.toml`.
- Any name, ability, item, sound, icon or sprite from an existing game. Kael is inspired by the idea of an arcane caster combining three elements, not by any specific character. Never write the names of the game or hero that inspired it, or of its three orbs, anywhere in the product, the docs, commit messages or marketing.

## Files and identifiers

| What | Name |
| --- | --- |
| Project config | `kael.toml` at the repository root (`kael init`) |
| User config | `$XDG_CONFIG_HOME/kael/kael.toml` (default `~/.config/kael/kael.toml`) |
| Invocation records | `$XDG_DATA_HOME/kael/invocations/` (default `~/.local/share/kael/`) |
| Repo-scoped files | `.kael/` (`.kael/setup.sh` runs in the vessel before each turn, again only when it changes) |
| Branches the agent works on | `kael/<invocation id>` |
| Environment variables | `KAEL_*` (today: `KAEL_DOCKER_IMAGE`) |
| npm scope | `@kael/*` (`@kael/agent`, `@kael/cli`) |

`kael.toml` shape:

```toml
[defaults]
model = "anthropic/claude-opus-5-5"
sandbox = "docker"
tools = ["core"]

[spells.review]
description = "Review the current branch and report bugs, without editing"
tools = ["core.read", "github"]
instructions = "Read the diff against main. Report only bugs you can reproduce."

[spells.local]
description = "Explain code with a local model"
model = "ollama/qwen3"
context_tokens = 32768
tools = ["core.read"]

[tools.mcp.github]
command = "github-mcp-server"
args = ["stdio"]
```

## CLI vocabulary

Commands are `kael <verb>` or `kael <noun> <verb>`, built from the terms above. Each command's one-line help says what it does in plain words; the lexicon term is the name, never the explanation.

Built:

```
kael init                 Create kael.toml with a default model, sandbox and tools
kael invoke [spell] [prompt]
                          Start an agent and give it a prompt
kael send <id> <prompt>   Send an invocation (a running agent) its next prompt
kael ls                   List invocations
kael dispel <id>          End an invocation and delete its vessel (alias: rm)
kael grimoire             List spells (agent templates)
kael grimoire new <name>  Add a spell to kael.toml
kael reagents             List models, sandboxes and tools, and check each is ready
```

Reserved for planned commands, with these meanings: `attach` (stream a detached invocation), `stop` (stop a detached turn), `shell` (open a shell in a vessel), `orbs` (list an invocation's memory), `keys` (store provider keys). Do not use these words for anything else.

## Code identifiers

- Public surfaces use the lexicon: the CLI, `kael.toml` keys, exported functions and types, docs and output.
- Internal identifiers may use the plain form (`sandbox`, `session`) where it reads better, but one concept keeps one name within a module.
- Names that are stored or sent elsewhere (record fields, config keys, branch prefixes, environment variables) change only with a migration that reads the old name.

## Visual identity

Dark, terminal-native, minimal. One accent per reagent, used for that reagent everywhere (CLI output, UI chips, diagrams) and nowhere else.

| Token | Hex | Use |
| --- | --- | --- |
| Obsidian | `#0B0B0F` | Background |
| Basalt | `#15151C` | Raised surfaces |
| Ash | `#8A8798` | Secondary text |
| Bone | `#E8E6EF` | Primary text |
| Violet | `#A78BFA` | Model |
| Cyan | `#22D3EE` | Sandbox and vessel |
| Amber | `#F5B544` | Tools |

The mark (three strokes in the reagent colours) is for the repository, npm and the CLI. The website uses the pixel mascots in `brand/computer/`: hooded in dark mode, white-haired in light mode. Both mascots present three cubes in the reagent colours, in the order violet, cyan, amber.

Accents carry meaning, so never use them for decoration or for status. Status (success, failure, warning) uses text and symbols first, so it reads without color and in `NO_COLOR` terminals.

The mark is a K drawn in three strokes: the stem in violet (model), the upper arm in cyan (sandbox), the lower arm in amber (tools). The wordmark is lowercase `kael` in Space Grotesk SemiBold; code and commands are set in JetBrains Mono. Files, sizes and usage are in [brand/](brand/README.md).
