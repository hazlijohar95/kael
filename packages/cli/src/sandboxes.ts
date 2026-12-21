import { existsSync } from "node:fs";

import { bashProvider, type SandboxHandle } from "@kael/agent";
import { connectSandbox, createSandbox, type Sandbox } from "@opencoredev/sandbox-sdk";
import type { Provider } from "@opencoredev/sandbox-sdk/provider";
import { Effect } from "effect";

import { ReagentError } from "./models";

interface SandboxKind {
  readonly description: string;
  readonly credentials: () => { ready: boolean; detail: string };
  readonly load: () => Promise<Provider>;
}

const envStatus = (...names: string[]) => () => {
  const missing = names.filter((name) => !process.env[name]?.trim());
  return missing.length === 0
    ? { ready: true, detail: `${names.join(", ")} set` }
    : { ready: false, detail: `${missing.join(", ")} not set` };
};

function dockerSocket(): string {
  const host = process.env.DOCKER_HOST?.trim();
  return host?.startsWith("unix://") ? host.slice("unix://".length) : host || "/var/run/docker.sock";
}

export const SANDBOXES: Readonly<Record<string, SandboxKind>> = {
  docker: {
    description: "a Docker container on this computer (image node:22-bookworm unless KAEL_DOCKER_IMAGE is set)",
    credentials: () => {
      const socket = dockerSocket();
      if (process.env.DOCKER_HOST && !process.env.DOCKER_HOST.startsWith("unix://")) {
        return { ready: false, detail: `DOCKER_HOST must be a unix:// socket, got ${process.env.DOCKER_HOST}` };
      }
      return existsSync(socket)
        ? { ready: true, detail: `Docker socket at ${socket}` }
        : { ready: false, detail: `no Docker socket at ${socket}; start Docker` };
    },
    load: async () => {
      const { local } = await import("@opencoredev/sandbox-sdk/local");
      const image = process.env.KAEL_DOCKER_IMAGE?.trim();
      return local(image ? { image } : {});
    },
  },
  e2b: {
    description: "an E2B cloud sandbox",
    credentials: envStatus("E2B_API_KEY"),
    load: async () => (await import("@opencoredev/sandbox-sdk/e2b")).e2b(),
  },
  daytona: {
    description: "a Daytona cloud sandbox",
    credentials: envStatus("DAYTONA_API_KEY"),
    load: async () => (await import("@opencoredev/sandbox-sdk/daytona")).daytona(),
  },
};

export function sandboxKind(name: string): SandboxKind {
  const kind = SANDBOXES[name];
  if (!kind) throw new ReagentError(`Sandbox "${name}" is not supported. Use one of: ${Object.keys(SANDBOXES).join(", ")}.`);
  return kind;
}

async function sandboxProvider(name: string): Promise<Provider> {
  const kind = sandboxKind(name);
  const status = kind.credentials();
  if (!status.ready) throw new ReagentError(`Sandbox "${name}" is unavailable: ${status.detail}.`);
  return bashProvider(await kind.load());
}

export interface Vessel {
  readonly sandbox: Sandbox;
  readonly handle: SandboxHandle;
}

function vessel(sandbox: Sandbox): Vessel {
  return {
    sandbox,
    handle: { id: sandbox.id, name: undefined, labels: sandbox.labels, keepAlive: Effect.void, sdk: sandbox },
  };
}

export async function startVessel(sandboxName: string, invocationId: string): Promise<Vessel> {
  const provider = await sandboxProvider(sandboxName);
  return vessel(await createSandbox(provider, { labels: { "kael-invocation": invocationId } }));
}

export async function connectVessel(sandboxName: string, vesselId: string): Promise<Vessel> {
  const provider = await sandboxProvider(sandboxName);
  return vessel(await connectSandbox(provider, vesselId));
}
