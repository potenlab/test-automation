import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export async function runCodexJson<T>(args: {
  prompt: string;
  schema: object;
  timeoutMs?: number;
  label?: string;
}): Promise<T> {
  const label = args.label ?? "codex";
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `${label}-`));
  const schemaPath = path.join(tmpDir, "schema.json");
  const outPath = path.join(tmpDir, "out.txt");
  fs.writeFileSync(schemaPath, JSON.stringify(args.schema));

  await spawnCodex(
    [
      "exec",
      "--skip-git-repo-check",
      "--sandbox",
      "read-only",
      "--ephemeral",
      "--output-schema",
      schemaPath,
      "--output-last-message",
      outPath,
      "--color",
      "never",
      args.prompt,
    ],
    args.timeoutMs ?? 180_000,
    label,
  );

  if (!fs.existsSync(outPath)) {
    throw new Error(`${label}: no output file`);
  }
  const raw = fs.readFileSync(outPath, "utf8").trim();
  const jsonText = extractJson(raw);
  try {
    return JSON.parse(jsonText) as T;
  } catch (err) {
    throw new Error(
      `${label}: JSON parse failed: ${(err as Error).message}\n---\n${raw.slice(0, 600)}`,
    );
  }
}

function extractJson(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith("{")) return trimmed;
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) return fenced[1].trim();
  const braceStart = trimmed.indexOf("{");
  const braceEnd = trimmed.lastIndexOf("}");
  if (braceStart >= 0 && braceEnd > braceStart) {
    return trimmed.slice(braceStart, braceEnd + 1);
  }
  return trimmed;
}

function spawnCodex(argv: string[], timeoutMs: number, label: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("codex", argv, { stdio: ["ignore", "pipe", "pipe"] });
    let stderrBuf = "";
    child.stderr.on("data", (d) => {
      stderrBuf += d.toString();
      if (stderrBuf.length > 500_000) stderrBuf = stderrBuf.slice(-100_000);
    });
    child.stdout.on("data", () => {});
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`${label}: timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`${label}: exited ${code}\nstderr: ${stderrBuf.slice(-1200)}`));
    });
  });
}
