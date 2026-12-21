import { ConfigProvider, Effect } from "effect";
import { TestClock } from "effect/testing";

import { SandboxError } from "../sandbox/errors";
import type { SandboxHandle, SandboxSession, SdkSandboxHandle } from "../sandbox/handle";

export const testConfig = (env: Record<string, string> = {}) => ConfigProvider.layer(ConfigProvider.fromUnknown(env));

export function fakeHandle(options: {
  id?: string;
  name?: string;
  labels?: Record<string, string>;
  keepAlive?: Effect.Effect<void, SandboxError>;
  sdk?: Partial<SdkSandboxHandle>;
} = {}): SandboxHandle {
  return {
    id: options.id ?? "sandbox-1",
    name: options.name,
    labels: options.labels ?? {},
    keepAlive: options.keepAlive ?? Effect.void,
    sdk: (options.sdk ?? {}) as SdkSandboxHandle,
  };
}

export function fakeSession(sdk: Partial<SdkSandboxHandle>, options: {
  workDir?: string;
  handle?: SandboxHandle;
} = {}): SandboxSession {
  const sandbox = options.handle ?? fakeHandle({ sdk });
  return { sandbox, sdk: sdk as SdkSandboxHandle, workDir: options.workDir ?? "/workspace/repo" };
}

export const flush = Effect.promise(() => new Promise<void>((resolve) => setTimeout(resolve, 0))).pipe(
  Effect.repeat({ times: 3 }),
);

export const advance = (millis: number, step = 1_000) => Effect.gen(function* () {
  yield* flush;
  for (let elapsed = 0; elapsed < millis; elapsed += step) {
    yield* TestClock.adjust(Math.min(step, millis - elapsed));
    yield* flush;
  }
});
