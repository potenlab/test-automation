import path from "node:path";
import fs from "node:fs";
import { ab, AgentBrowserError } from "./agent-browser";
import { loginIfCredentials } from "./auth-vault";
import { generateSteps } from "./codex";
import { publicRunDir, relPublic } from "./paths";
import {
  createRun,
  createStep,
  getProject,
  getTest,
  listStepsForRun,
  updateRun,
  updateStep,
} from "./repos";
import { takeScreenshot } from "./video";
import { renderTestRunVideo, secondsToFrames } from "./remotion-render";
import type { TestRunProps, StepProps } from "@/remotion/types";

const activeRuns = new Set<string>();

export function isRunning(runId: string) {
  return activeRuns.has(runId);
}

export async function startRun(testId: string): Promise<string> {
  const test = getTest(testId);
  if (!test) throw new Error(`Test not found: ${testId}`);
  const run = createRun(testId);
  activeRuns.add(run.id);
  // fire and forget - errors are captured into the DB
  executeRun(test.id, run.id).finally(() => activeRuns.delete(run.id));
  return run.id;
}

async function executeRun(testId: string, runId: string) {
  const test = getTest(testId);
  if (!test) {
    updateRun(runId, {
      status: "failed",
      errorMessage: "Test not found",
      finishedAt: new Date().toISOString(),
    });
    return;
  }

  const outDir = publicRunDir(runId);
  const session = `run-${runId}`;

  updateRun(runId, { status: "running", startedAt: new Date().toISOString() });

  // 1. Generate steps via codex
  let generated: Awaited<ReturnType<typeof generateSteps>>;
  try {
    generated = await generateSteps({
      name: test.name,
      description: test.description,
      baseUrl: test.baseUrl ?? "about:blank",
    });
  } catch (err) {
    updateRun(runId, {
      status: "failed",
      errorMessage: `Step generation failed: ${(err as Error).message}`,
      finishedAt: new Date().toISOString(),
    });
    return;
  }

  // Persist step rows
  for (let i = 0; i < generated.length; i++) {
    createStep({
      runId,
      stepIndex: i,
      description: generated[i].description,
      command: JSON.stringify(generated[i].command),
    });
  }

  // 2. Boot browser session + optional authentication
  try {
    const project = test.projectId ? getProject(test.projectId) : null;
    if (project?.hasCredentials) {
      await ab(session, ["open", project.loginUrl ?? project.baseUrl], {
        timeoutMs: 30_000,
      });
      await loginIfCredentials(session, project);
    } else {
      await ab(session, ["open", "about:blank"], { timeoutMs: 30_000 });
    }
  } catch (err) {
    updateRun(runId, {
      status: "failed",
      errorMessage: `Browser init failed: ${(err as Error).message}`,
      finishedAt: new Date().toISOString(),
    });
    await tryClose(session);
    return;
  }

  // 3. Execute steps sequentially, capturing screenshots + timing
  const stepRows = listStepsForRun(runId);
  let failedMessage: string | null = null;
  const stepTimings: { stepIndex: number; durationMs: number; preScreenshot: string | null }[] = [];

  for (const stepRow of stepRows) {
    const argv: string[] = JSON.parse(stepRow.command);

    const preScreenshotAbs = path.join(outDir, `step-${stepRow.stepIndex}-pre.png`);
    try {
      await takeScreenshot(session, preScreenshotAbs);
    } catch {
      // best-effort
    }

    const startedAt = Date.now();
    updateStep(stepRow.id, {
      status: "running",
      startedAt: new Date(startedAt).toISOString(),
    });

    try {
      const { stdout } = await ab(session, argv, { timeoutMs: 60_000 });
      const postScreenshotAbs = path.join(outDir, `step-${stepRow.stepIndex}.png`);
      try {
        await takeScreenshot(session, postScreenshotAbs);
      } catch {
        // best-effort
      }
      const finishedAt = Date.now();
      updateStep(stepRow.id, {
        status: "passed",
        output: stdout.slice(0, 4000),
        screenshotPath: fs.existsSync(postScreenshotAbs)
          ? relPublic(postScreenshotAbs)
          : null,
        finishedAt: new Date(finishedAt).toISOString(),
      });
      stepTimings.push({
        stepIndex: stepRow.stepIndex,
        durationMs: finishedAt - startedAt,
        preScreenshot: fs.existsSync(preScreenshotAbs) ? preScreenshotAbs : null,
      });
    } catch (err) {
      // On failure, capture a post-failure screenshot too
      const postScreenshotAbs = path.join(outDir, `step-${stepRow.stepIndex}.png`);
      try {
        await takeScreenshot(session, postScreenshotAbs);
      } catch {
        // ignore
      }
      const finishedAt = Date.now();
      const message =
        err instanceof AgentBrowserError
          ? `${err.message}\nstderr: ${err.stderr}`.slice(0, 4000)
          : (err as Error).message;
      updateStep(stepRow.id, {
        status: "failed",
        errorMessage: message,
        screenshotPath: fs.existsSync(postScreenshotAbs)
          ? relPublic(postScreenshotAbs)
          : null,
        finishedAt: new Date(finishedAt).toISOString(),
      });
      stepTimings.push({
        stepIndex: stepRow.stepIndex,
        durationMs: finishedAt - startedAt,
        preScreenshot: fs.existsSync(preScreenshotAbs) ? preScreenshotAbs : null,
      });
      failedMessage = message;
      break;
    }
  }

  await tryClose(session);

  // 4. Render video via Remotion using the screenshots + step data
  let videoRel: string | null = null;
  try {
    const renderedRows = listStepsForRun(runId);
    const videoProps = buildVideoProps(
      { testId: test.testId, testName: test.name, baseUrl: test.baseUrl ?? null },
      renderedRows,
      stepTimings,
      outDir,
    );
    if (videoProps.steps.length > 0) {
      const videoPath = path.join(outDir, "video.mp4");
      await renderTestRunVideo({ props: videoProps, outPath: videoPath });
      videoRel = relPublic(videoPath);
    }
  } catch (err) {
    console.error("remotion render failed", err);
  }

  updateRun(runId, {
    status: failedMessage ? "failed" : "passed",
    videoPath: videoRel,
    errorMessage: failedMessage,
    finishedAt: new Date().toISOString(),
  });
}

function buildVideoProps(
  test: { testId: string; testName: string; baseUrl: string | null },
  stepRows: ReturnType<typeof listStepsForRun>,
  timings: { stepIndex: number; durationMs: number; preScreenshot: string | null }[],
  _outDir: string,
): TestRunProps {
  const timingByIndex = new Map(timings.map((t) => [t.stepIndex, t]));

  const steps: StepProps[] = [];
  for (const row of stepRows) {
    const timing = timingByIndex.get(row.stepIndex);
    const screenshotAbs = row.screenshotPath
      ? path.join(process.cwd(), "public", row.screenshotPath.replace(/^\//, ""))
      : timing?.preScreenshot ?? null;
    if (!screenshotAbs || !fs.existsSync(screenshotAbs)) continue;

    const argv: string[] = safeParse(row.command) ?? [];
    const durationSec = Math.min(6, Math.max(1.8, (timing?.durationMs ?? 1500) / 1000 + 0.8));
    steps.push({
      stepIndex: row.stepIndex,
      description: row.description,
      command: argv.join(" "),
      status: row.status === "pending" || row.status === "running" ? "pending" : row.status,
      screenshotUrl: pngToDataUri(screenshotAbs),
      durationFrames: secondsToFrames(durationSec),
      errorMessage: row.errorMessage,
    });
  }

  const totalFrames = steps.reduce((a, s) => a + s.durationFrames, 0) || 60;
  return {
    testId: test.testId,
    testName: test.testName,
    baseUrl: test.baseUrl,
    steps,
    totalFrames,
  };
}

function pngToDataUri(absPath: string): string {
  const buf = fs.readFileSync(absPath);
  return `data:image/png;base64,${buf.toString("base64")}`;
}

function safeParse(s: string): string[] | null {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

async function tryClose(session: string) {
  try {
    await ab(session, ["close"], { timeoutMs: 15_000 });
  } catch {
    // ignore
  }
}
