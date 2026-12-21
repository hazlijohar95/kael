import { randomBytes } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { UIMessage } from "ai";

import { dataHome } from "./config";

export interface Invocation {
  readonly id: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly spell?: string | undefined;
  readonly instructions?: string | undefined;
  readonly model: string;
  readonly sandbox: string;
  readonly tools: readonly string[];
  readonly contextTokens?: number | undefined;
  readonly vesselId: string;
  readonly workDir: string;
  readonly repoRoot: string;
  readonly branch: string;
  readonly turns: number;
  readonly messages: readonly UIMessage[];
}

const ID = /^[a-f0-9]{8}$/;

function invocationsDir() {
  const dir = join(dataHome(), "invocations");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

const recordPath = (id: string) => join(invocationsDir(), `${id}.json`);

export function newInvocationId() {
  return randomBytes(4).toString("hex");
}

export function saveInvocation(invocation: Invocation) {
  const path = recordPath(invocation.id);
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(invocation, null, 2)}\n`, { mode: 0o600 });
  renameSync(temporary, path);
}

export class InvocationNotFound extends Error {
  override readonly name = "InvocationNotFound";
  constructor(id: string) {
    super(`No invocation with id "${id}". Run 'kael ls' to list them.`);
  }
}

function parseInvocation(text: string, path: string): Invocation {
  const value: unknown = JSON.parse(text);
  if (typeof value !== "object" || value === null || !("id" in value) || typeof value.id !== "string") {
    throw new Error(`${path} is not an invocation record.`);
  }
  return value as Invocation;
}

export function loadInvocation(idOrPrefix: string): Invocation {
  const id = idOrPrefix.trim().toLowerCase();
  if (ID.test(id)) {
    try {
      return parseInvocation(readFileSync(recordPath(id), "utf8"), recordPath(id));
    } catch (cause) {
      if (cause instanceof Error && "code" in cause && cause.code === "ENOENT") throw new InvocationNotFound(id);
      throw cause;
    }
  }
  const matches = listInvocations().filter((invocation) => invocation.id.startsWith(id));
  if (matches.length === 1) return matches[0]!;
  if (matches.length > 1) throw new Error(`"${idOrPrefix}" matches ${matches.length} invocations; give more of the id.`);
  throw new InvocationNotFound(idOrPrefix);
}

export function listInvocations(): Invocation[] {
  const dir = invocationsDir();
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => parseInvocation(readFileSync(join(dir, name), "utf8"), join(dir, name)))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function deleteInvocation(id: string) {
  rmSync(recordPath(id), { force: true });
}
