import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { hostSession } from "@kael/agent/testing";
import { afterEach, describe, expect, it } from "vitest";

import { bringBackBranch, hostRepo, RepoError, sendRepository } from "./repo";

const IDENTITY = ["-c", "user.name=Test", "-c", "user.email=test@example.com"];
const git = (cwd: string, ...args: string[]) => execFileSync("git", [...IDENTITY, ...args], { cwd, encoding: "utf8" }).trim();

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
});

async function setup() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "kael-repo-")));
  dirs.push(base);
  const host = join(base, "host");
  mkdirSync(host);
  git(host, "init", "--quiet", "-b", "main");
  writeFileSync(join(host, "a.txt"), "one\n");
  git(host, "add", ".");
  git(host, "commit", "--quiet", "-m", "first");
  mkdirSync(join(base, "vessel"));
  const workDir = join(base, "vessel", "app");
  const session = await hostSession(workDir);
  return { host, workDir, sandbox: session.sdk };
}

describe("repository round trip", () => {
  it("copies HEAD into the vessel and brings the agent's branch back, committing leftovers", async () => {
    const { host, workDir, sandbox } = await setup();
    writeFileSync(join(host, "local-only.txt"), "not sent\n");
    const repo = await hostRepo(host);
    expect(repo.dirty).toBe(true);

    await sendRepository({ sandbox, repo, workDir, branch: "kael/t1" });
    expect(git(workDir, "rev-parse", "--abbrev-ref", "HEAD")).toBe("kael/t1");
    expect(existsSync(join(workDir, "local-only.txt"))).toBe(false);

    writeFileSync(join(workDir, "b.txt"), "agent\n");
    const first = await bringBackBranch({ sandbox, repoRoot: host, workDir, branch: "kael/t1", turn: 1 });
    expect(first.committedLeftovers).toBe(true);
    expect(git(host, "show", "kael/t1:b.txt")).toBe("agent");
    expect(git(host, "log", "-1", "--format=%s", "kael/t1")).toBe("kael: uncommitted work after turn 1");

    writeFileSync(join(workDir, "b.txt"), "agent again\n");
    git(workDir, "commit", "--quiet", "-am", "agent commit");
    const second = await bringBackBranch({ sandbox, repoRoot: host, workDir, branch: "kael/t1", turn: 2 });
    expect(second.committedLeftovers).toBe(false);
    expect(git(host, "rev-parse", "kael/t1")).toBe(second.commit);
    expect(git(host, "rev-parse", "--abbrev-ref", "HEAD")).toBe("main");
  });

  it("refuses to move the branch while it is checked out locally", async () => {
    const { host, workDir, sandbox } = await setup();
    await sendRepository({ sandbox, repo: await hostRepo(host), workDir, branch: "kael/t2" });
    await bringBackBranch({ sandbox, repoRoot: host, workDir, branch: "kael/t2", turn: 1 });
    git(host, "checkout", "--quiet", "kael/t2");
    await expect(bringBackBranch({ sandbox, repoRoot: host, workDir, branch: "kael/t2", turn: 2 })).rejects.toThrow(RepoError);
  });

  it("explains a directory that is not a repository", async () => {
    const base = realpathSync(mkdtempSync(join(tmpdir(), "kael-norepo-")));
    dirs.push(base);
    await expect(hostRepo(base)).rejects.toThrow(/inside a Git repository/);
  });
});
