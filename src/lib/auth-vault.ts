import { spawn } from "node:child_process";
import { ab } from "./agent-browser";
import type { ProjectRow } from "./db";
import { updateProject } from "./repos";

function vaultName(projectId: string): string {
  return `proj-${projectId}`;
}

/**
 * Store credentials in agent-browser's encrypted auth vault.
 * The password is passed via stdin and never retained in our DB.
 */
export async function saveProjectCredentials(args: {
  projectId: string;
  loginUrl: string;
  username: string;
  password: string;
}): Promise<void> {
  await runWithStdinPassword(
    [
      "auth",
      "save",
      vaultName(args.projectId),
      "--url",
      args.loginUrl,
      "--username",
      args.username,
      "--password-stdin",
    ],
    args.password,
  );
}

export async function deleteProjectCredentials(projectId: string): Promise<void> {
  try {
    await runNoStdin(["auth", "delete", vaultName(projectId)]);
  } catch {
    // idempotent
  }
}

/**
 * If the project has stored credentials, log in inside the given browser session.
 * Errors are thrown so the caller can decide whether to surface or continue.
 */
export async function loginIfCredentials(
  session: string,
  project: ProjectRow,
): Promise<void> {
  if (!project.hasCredentials) return;
  await ab(session, ["auth", "login", vaultName(project.id)], {
    timeoutMs: 45_000,
  });
}

/**
 * Save credentials if provided, otherwise clear stored credentials if present.
 * Updates the project row flags.
 */
export async function syncProjectCredentials(
  project: ProjectRow,
  creds: { username: string; password: string; loginUrl: string } | null,
): Promise<void> {
  if (creds) {
    await saveProjectCredentials({
      projectId: project.id,
      loginUrl: creds.loginUrl,
      username: creds.username,
      password: creds.password,
    });
    updateProject(project.id, {
      hasCredentials: 1,
      username: creds.username,
      loginUrl: creds.loginUrl,
    });
  } else if (project.hasCredentials) {
    await deleteProjectCredentials(project.id);
    updateProject(project.id, {
      hasCredentials: 0,
      username: null,
      loginUrl: null,
    });
  }
}

function runWithStdinPassword(argv: string[], password: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("agent-browser", argv, {
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (d) => (stderr += d.toString()));
    child.stdout.on("data", () => {});
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`agent-browser auth save timed out`));
    }, 60_000);
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`agent-browser auth save exited ${code}: ${stderr.slice(-800)}`));
    });
    child.stdin.write(password);
    child.stdin.end();
  });
}

function runNoStdin(argv: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("agent-browser", argv, { stdio: "ignore" });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`agent-browser ${argv.join(" ")} timed out`));
    }, 30_000);
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`agent-browser ${argv.join(" ")} exited ${code}`));
    });
  });
}
