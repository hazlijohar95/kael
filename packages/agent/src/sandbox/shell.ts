import { SANDBOX_HOME } from "./repo-path";

export const COMMAND_TIMEOUT_EXIT_CODE = 124;

export const SANDBOX_ENV_FILE = `${SANDBOX_HOME}/.kael/env`;

export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export const loadSandboxEnv = `if [ -r ${SANDBOX_ENV_FILE} ]; then . ${SANDBOX_ENV_FILE}; fi`;

export const unloadSandboxEnv = 'for kael_name in ${KAEL_ENV_NAMES-}; do unset "$kael_name" 2>/dev/null || true; done';

export function bashCommand(command: string): string {
  return `bash -lc ${shellQuote(`${loadSandboxEnv}\n${command}`)}`;
}
