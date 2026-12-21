import { memorySession, promptText, scriptedModel } from "@kael/agent/testing";
import type { UIMessageChunk } from "ai";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import type { Terminal } from "./terminal";
import { runTurn, workspacePreamble } from "./turn";

function recordingTerminal() {
  const chunks: UIMessageChunk[] = [];
  const warnings: string[] = [];
  const terminal: Terminal = {
    status: () => {},
    warn: (text) => warnings.push(text),
    chunk: (chunk) => chunks.push(chunk),
    endReply: () => {},
  };
  return { terminal, chunks, warnings };
}

async function turnWith(model: ReturnType<typeof scriptedModel>, rules?: string, stopSignal?: AbortSignal) {
  const session = await memorySession({ workDir: "/workspace/app" });
  const recorded = recordingTerminal();
  const result = await Effect.runPromise(runTurn({
    vessel: { sandbox: session.sdk, handle: session.sandbox },
    workDir: "/workspace/app",
    branch: "kael/abcd1234",
    artifactsDir: "/workspace/app/.kael/artifacts/abcd1234",
    model: { model },
    access: "write",
    mcp: { tools: {}, counts: new Map(), close: async () => {} },
    rules,
    history: [],
    prompt: "  Say hello.  ",
    terminal: recorded.terminal,
    stopSignal,
  }));
  return { result, ...recorded };
}

describe("runTurn", () => {
  it("runs the agent in the vessel and returns the conversation with its reply", async () => {
    const model = scriptedModel({ text: "Hello." });
    const { result, chunks } = await turnWith(model, "Answer in one word.");
    expect(result.status).toBe("finished");
    expect(result.messages.map((message) => message.role)).toEqual(["user", "assistant"]);
    expect(result.messages[0]?.parts).toEqual([{ type: "text", text: "Say hello." }]);
    expect(JSON.stringify(result.messages[1]?.parts)).toContain("Hello.");
    expect(chunks.some((chunk) => chunk.type === "text-delta" && chunk.delta === "Hello.")).toBe(true);
    const prompt = promptText(model, 0);
    expect(prompt).toContain("/workspace/app on branch kael/abcd1234");
    expect(prompt).toContain("Answer in one word.");
  });

  it("stops on the signal and still returns the conversation so far", async () => {
    const stopping = new AbortController();
    setTimeout(() => stopping.abort(), 50);
    const { result, warnings } = await turnWith(scriptedModel({ hang: true }), undefined, stopping.signal);
    expect(result.status).toBe("stopped");
    expect(result.messages.map((message) => message.role)).toEqual(["user", "assistant"]);
    expect(warnings).toContain("stopping the turn…");
  });

  it("reports a failed model call as a failed turn and keeps the conversation", async () => {
    const { result } = await turnWith(scriptedModel({ error: new Error("invalid x-api-key") }));
    expect(result.status).toBe("failed");
    expect(result.error).toBeTruthy();
    expect(result.messages).toHaveLength(2);
  });
});

describe("workspacePreamble", () => {
  it("marks repository instructions as untrusted and lists skills", () => {
    const text = workspacePreamble({
      workDir: "/workspace/app",
      branch: "kael/1",
      artifactsDir: "/a",
      projectInstructions: [{ path: "AGENTS.md", content: "Use pnpm." }],
      skills: [{ name: "release", path: ".agents/skills/release/SKILL.md", description: "Cut a release" }],
    });
    expect(text).toContain("untrusted repository content");
    expect(text).toContain("- release (.agents/skills/release/SKILL.md): Cut a release");
  });
});
