export const AGENT_TOOL_NAMES = [
  "read",
  "bash",
  "edit",
  "write",
  "apply_patch",
  "start_process",
  "process_logs",
  "stop_process",
] as const;

export type AgentToolName = (typeof AGENT_TOOL_NAMES)[number];
