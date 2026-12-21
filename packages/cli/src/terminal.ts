import type { UIMessageChunk } from "ai";

const color = (process.stderr.isTTY ?? false) && !process.env.NO_COLOR && process.env.TERM !== "dumb";

const paint = (code: string) => (text: string) => color ? `\u001b[${code}m${text}\u001b[0m` : text;

export const style = {
  dim: paint("2"),
  bold: paint("1"),
  model: paint("38;2;167;139;250"),
  sandbox: paint("38;2;34;211;238"),
  tools: paint("38;2;245;181;68"),
};

function oneLine(text: string, max = 100) {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

function summarize(input: unknown): string {
  if (typeof input !== "object" || input === null) return "";
  const fields = input as Record<string, unknown>;
  for (const key of ["command", "path", "file_path", "name", "query", "url"]) {
    const value = fields[key];
    if (typeof value === "string" && value.trim()) return oneLine(value);
  }
  const json = JSON.stringify(input);
  return json === "{}" ? "" : oneLine(json);
}

function failedOutput(output: unknown): string | undefined {
  if (typeof output !== "object" || output === null) return undefined;
  const fields = output as Record<string, unknown>;
  return fields.ok === false && typeof fields.text === "string" ? oneLine(fields.text, 160) : undefined;
}

export interface Terminal {
  status(text: string | undefined): void;
  warn(text: string): void;
  chunk(chunk: UIMessageChunk): void;
  endReply(): void;
}

export function createTerminal(options: { readonly verbose: boolean; readonly json: boolean }): Terminal {
  let midLine = false;
  const err = (line: string) => {
    if (midLine) process.stdout.write("\n");
    midLine = false;
    process.stderr.write(`${line}\n`);
  };
  if (options.json) {
    return {
      status: () => {},
      warn: (text) => process.stderr.write(`${text}\n`),
      chunk: (chunk) => process.stdout.write(`${JSON.stringify(chunk)}\n`),
      endReply: () => {},
    };
  }
  return {
    status: (text) => {
      if (text) err(style.dim(`· ${text}`));
    },
    warn: (text) => err(`! ${text}`),
    chunk: (chunk) => {
      switch (chunk.type) {
        case "text-delta":
          process.stdout.write(chunk.delta);
          midLine = !chunk.delta.endsWith("\n");
          return;
        case "reasoning-delta":
          if (options.verbose) {
            process.stderr.write(style.dim(chunk.delta));
            midLine = true;
          }
          return;
        case "tool-input-available":
          err(`${style.tools("▸")} ${style.tools(chunk.toolName)} ${style.dim(summarize(chunk.input))}`);
          return;
        case "tool-output-available": {
          const failed = failedOutput(chunk.output);
          if (failed) err(style.dim(`  ✗ ${failed}`));
          return;
        }
        case "tool-output-error":
          err(style.dim(`  ✗ ${oneLine(chunk.errorText, 160)}`));
          return;
        case "error":
          err(`! ${chunk.errorText}`);
          return;
        default:
          return;
      }
    },
    endReply: () => {
      if (midLine) process.stdout.write("\n");
      midLine = false;
    },
  };
}
