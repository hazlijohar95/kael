import { createMCPClient, type MCPClient } from "@ai-sdk/mcp";
import { StdioMCPTransport } from "@ai-sdk/mcp/mcp-stdio";
import type { ToolSet } from "ai";

import type { McpServer } from "./config";
import { ReagentError } from "./models";

export const BUILT_IN_TOOLS = {
  core: "read, run and edit files in the vessel, and run background processes",
  "core.read": "read files and run commands in the vessel, without the edit tools",
} as const;

export type MachineAccess = "read" | "write";

export interface ToolChoice {
  readonly access: MachineAccess;
  readonly mcp: readonly McpServer[];
}

export function chooseTools(names: readonly string[], servers: ReadonlyMap<string, McpServer>): ToolChoice {
  const builtIn = names.filter((name) => Object.hasOwn(BUILT_IN_TOOLS, name));
  if (builtIn.length !== 1) {
    throw new ReagentError(`Tools must include exactly one of ${Object.keys(BUILT_IN_TOOLS).join(" or ")}; got [${names.join(", ")}].`);
  }
  const mcp = names.filter((name) => !Object.hasOwn(BUILT_IN_TOOLS, name)).map((name) => {
    const server = servers.get(name);
    if (!server) throw new ReagentError(`Tool "${name}" is neither a built-in tool set nor an MCP server in [tools.mcp].`);
    return server;
  });
  return { access: builtIn[0] === "core" ? "write" : "read", mcp };
}

const TOOL_NAME = /[^a-zA-Z0-9_-]/g;

async function connect(server: McpServer): Promise<MCPClient> {
  const transport = server.command
    ? new StdioMCPTransport({
        command: server.command,
        ...(server.args ? { args: [...server.args] } : {}),
        env: { ...inheritedEnv(), ...server.env },
        stderr: "ignore",
      })
    : { type: "http" as const, url: server.url ?? "", ...(server.headers ? { headers: { ...server.headers } } : {}) };
  try {
    return await createMCPClient({ transport, name: "kael" });
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new ReagentError(`MCP server "${server.name}" did not start: ${reason}`);
  }
}

function inheritedEnv(): Record<string, string> {
  return Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));
}

export interface McpTools {
  readonly tools: ToolSet;
  readonly counts: ReadonlyMap<string, number>;
  close(): Promise<void>;
}

export async function openMcpTools(servers: readonly McpServer[]): Promise<McpTools> {
  const clients: MCPClient[] = [];
  const close = async () => {
    await Promise.allSettled(clients.map((client) => client.close()));
  };
  const tools: ToolSet = {};
  const counts = new Map<string, number>();
  try {
    for (const server of servers) {
      const client = await connect(server);
      clients.push(client);
      const served = await client.tools();
      let count = 0;
      for (const [name, tool] of Object.entries(served)) {
        tools[`${server.name}_${name}`.replace(TOOL_NAME, "_").slice(0, 64)] = tool;
        count += 1;
      }
      counts.set(server.name, count);
    }
  } catch (cause) {
    await close();
    throw cause;
  }
  return { tools, counts, close };
}
