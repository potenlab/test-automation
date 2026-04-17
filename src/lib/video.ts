import { spawn } from "node:child_process";

export async function takeScreenshot(session: string, outPath: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn("agent-browser", ["--session", session, "screenshot", outPath], {
      stdio: "ignore",
    });
    child.on("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`screenshot failed: ${code}`)),
    );
    child.on("error", reject);
  });
}
