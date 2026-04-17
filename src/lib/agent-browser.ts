import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileP = promisify(execFile);

const ALLOWED_COMMANDS = new Set([
  "open",
  "goto",
  "navigate",
  "click",
  "dblclick",
  "focus",
  "type",
  "fill",
  "press",
  "hover",
  "select",
  "check",
  "uncheck",
  "scroll",
  "scrollintoview",
  "screenshot",
  "snapshot",
  "close",
  "get",
  "is",
  "find",
  "wait",
  "back",
  "forward",
  "reload",
  "auth",
]);

export class AgentBrowserError extends Error {
  stderr: string;
  stdout: string;
  code: number | null;
  constructor(message: string, opts: { stderr: string; stdout: string; code: number | null }) {
    super(message);
    this.stderr = opts.stderr;
    this.stdout = opts.stdout;
    this.code = opts.code;
  }
}

export type AbRun = { stdout: string; stderr: string };

export async function ab(
  session: string,
  args: string[],
  opts: { timeoutMs?: number } = {},
): Promise<AbRun> {
  if (args.length === 0) throw new Error("agent-browser called with empty args");
  const root = args[0];
  if (!ALLOWED_COMMANDS.has(root)) {
    throw new Error(`agent-browser command not allowed: ${root}`);
  }
  const fullArgs = ["--session", session, ...args];
  try {
    const { stdout, stderr } = await execFileP("agent-browser", fullArgs, {
      timeout: opts.timeoutMs ?? 30_000,
      maxBuffer: 16 * 1024 * 1024,
    });
    return { stdout, stderr };
  } catch (err) {
    const e = err as NodeJS.ErrnoException & {
      stdout?: string;
      stderr?: string;
      code?: number | null;
    };
    throw new AgentBrowserError(
      `agent-browser ${args.join(" ")} failed: ${e.message}`,
      { stdout: e.stdout ?? "", stderr: e.stderr ?? "", code: typeof e.code === "number" ? e.code : null },
    );
  }
}

export async function getCdpUrl(session: string): Promise<string> {
  const { stdout } = await ab(session, ["get", "cdp-url"]);
  const trimmed = stdout.trim();
  const match = trimmed.match(/(ws:\/\/\S+)/);
  if (!match) throw new Error(`Could not parse CDP URL from: ${trimmed}`);
  return match[1];
}
