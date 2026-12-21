# Kael

Kael is an open-source agent orchestrator: `kael invoke` binds a model, a sandbox and tools, runs the agent loop in `packages/agent` on this computer, and executes its tools in a sandbox through `@opencoredev/sandbox-sdk`. The agent's work comes back as branch `kael/<id>` through Git bundles (`packages/cli/src/repo.ts`).

Work is done when `pnpm check` and `pnpm test` pass.

## Naming

Read [BRAND_LEXICON.md](BRAND_LEXICON.md) before naming anything a user sees: commands, flags, config keys, exported APIs, output, errors or docs. Use its terms with its meanings, and pair each with its plain meaning in help and errors.

## Code

- TypeScript, strict. No `any` in any spelling (`as any`, `as unknown as X`, `@ts-ignore`, `@ts-expect-error`); narrow `unknown` instead.
- `packages/agent` takes an AI SDK `LanguageModel` and a sandbox-sdk `Sandbox`, and never imports a model provider or a specific sandbox provider. Those live in `packages/cli`.
- The agent loop and its tools are Effect programs with typed errors; the CLI is plain async code that runs them at the edge.
- Errors say what failed in plain words, then what to do. Exit codes: 0 ok, 1 turn failed, 2 usage, 3 a reagent is unavailable, 130 interrupted.

## Tests

Some tests run real shell commands and Git on this computer and write to the system temp directory.
