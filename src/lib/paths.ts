import path from "node:path";
import fs from "node:fs";

export const DATA_DIR = path.join(process.cwd(), "data");
export const RUNS_DIR = path.join(DATA_DIR, "runs");
export const PUBLIC_RUNS_DIR = path.join(process.cwd(), "public", "runs");

export function runDir(runId: string) {
  const dir = path.join(RUNS_DIR, runId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function publicRunDir(runId: string) {
  const dir = path.join(PUBLIC_RUNS_DIR, runId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function relPublic(absPath: string): string {
  const pub = path.join(process.cwd(), "public");
  if (absPath.startsWith(pub)) {
    return absPath.slice(pub.length).replace(/\\/g, "/");
  }
  return absPath;
}
