import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, posix } from "node:path";
import { promisify } from "node:util";

import { shellQuote } from "@kael/agent";
import type { Sandbox } from "@opencoredev/sandbox-sdk";

const exec = promisify(execFile);

export class RepoError extends Error {
  override readonly name = "RepoError";
}

async function git(cwd: string, args: readonly string[]) {
  try {
    const { stdout } = await exec("git", args, { cwd, maxBuffer: 64 * 1024 * 1024 });
    return stdout.trim();
  } catch (cause) {
    const stderr = typeof cause === "object" && cause !== null && "stderr" in cause ? String(cause.stderr).trim() : "";
    throw new RepoError(`git ${args[0]} failed${stderr ? `: ${stderr}` : ""}`);
  }
}

export interface HostRepo {
  readonly root: string;
  readonly head: string;
  readonly dirty: boolean;
}

export async function hostRepo(cwd: string): Promise<HostRepo> {
  const root = await git(cwd, ["rev-parse", "--show-toplevel"]).catch(() => {
    throw new RepoError("Run kael inside a Git repository: the agent works on a copy of it.");
  });
  const head = await git(root, ["rev-parse", "--verify", "HEAD"]).catch(() => {
    throw new RepoError("This repository has no commits yet. Commit once, then invoke again.");
  });
  const dirty = (await git(root, ["status", "--porcelain"])).length > 0;
  return { root, head, dirty };
}

const vesselBundle = (workDir: string, direction: "in" | "out") => `${posix.dirname(workDir)}/.kael-${direction}.bundle`;

async function run(sandbox: Sandbox, what: string, command: string, cwd = "/") {
  const result = await sandbox.run(command, { cwd, timeoutMs: 10 * 60_000 });
  if (!result.ok) throw new RepoError(`Could not ${what} in the vessel: ${(result.output || result.stderr).trim().slice(-2_000) || `exit ${result.exitCode}`}`);
  return result.stdout.trim();
}

async function withTemporaryDir<A>(use: (dir: string) => Promise<A>): Promise<A> {
  const dir = await mkdtemp(join(tmpdir(), "kael-"));
  try {
    return await use(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function sendRepository(options: {
  readonly sandbox: Sandbox;
  readonly repo: HostRepo;
  readonly workDir: string;
  readonly branch: string;
}) {
  const { sandbox, repo, workDir, branch } = options;
  const bundle = await withTemporaryDir(async (dir) => {
    const path = join(dir, "repo.bundle");
    await git(repo.root, ["bundle", "create", path, "HEAD"]);
    return readFile(path);
  });
  const inbound = vesselBundle(workDir, "in");
  await sandbox.files.write(inbound, new Uint8Array(bundle));
  await run(sandbox, "check out the repository", [
    "command -v git >/dev/null || { echo 'git is not installed in this sandbox image' >&2; exit 1; }",
    `rm -rf ${shellQuote(workDir)}`,
    `git clone --quiet ${shellQuote(inbound)} ${shellQuote(workDir)}`,
    `cd ${shellQuote(workDir)}`,
    `git checkout --quiet -b ${shellQuote(branch)}`,
    "git remote remove origin",
    "git config user.name Kael",
    "git config user.email agent@kael.computer",
    `rm -f ${shellQuote(inbound)}`,
  ].join(" && "));
}

export interface BroughtBack {
  readonly commit: string;
  readonly committedLeftovers: boolean;
}

export async function bringBackBranch(options: {
  readonly sandbox: Sandbox;
  readonly repoRoot: string;
  readonly workDir: string;
  readonly branch: string;
  readonly turn: number;
}): Promise<BroughtBack> {
  const { sandbox, repoRoot, workDir, branch, turn } = options;
  const status = await run(sandbox, "read the working tree", "git status --porcelain", workDir);
  if (status) await run(sandbox, "commit the agent's changes", `git add -A && git commit --quiet --no-verify -m ${shellQuote(`kael: uncommitted work after turn ${turn}`)}`, workDir);
  const outbound = vesselBundle(workDir, "out");
  const commit = await run(sandbox, "bundle the agent's branch", `git rev-parse ${shellQuote(branch)} && git bundle create --quiet ${shellQuote(outbound)} ${shellQuote(branch)}`, workDir);
  const bundle = await sandbox.files.read(outbound, { as: "bytes" });
  const checkedOut = await git(repoRoot, ["symbolic-ref", "--quiet", "--short", "HEAD"]).catch(() => "");
  if (checkedOut === branch) {
    throw new RepoError(`Branch ${branch} is checked out here, so Kael cannot update it. Switch to another branch, then run 'kael send' again.`);
  }
  await withTemporaryDir(async (dir) => {
    const path = join(dir, "out.bundle");
    await writeFile(path, bundle);
    await git(repoRoot, ["fetch", "--quiet", path, `+${branch}:${branch}`]);
  });
  return { commit: commit.split("\n")[0] ?? "", committedLeftovers: status.length > 0 };
}
