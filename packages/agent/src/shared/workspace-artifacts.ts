export const WORKSPACE_ARTIFACTS_DIR = ".kael/artifacts";

export function invocationArtifactsDir(invocationId: string) {
  return `${WORKSPACE_ARTIFACTS_DIR}/${invocationId.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
}
