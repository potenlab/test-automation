import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export type GeneratedStep = {
  description: string;
  command: string[];
};

const STEP_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["steps"],
  properties: {
    steps: {
      type: "array",
      minItems: 3,
      maxItems: 30,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["description", "command"],
        properties: {
          description: { type: "string", minLength: 1 },
          command: {
            type: "array",
            minItems: 1,
            items: { type: "string" },
          },
        },
      },
    },
  },
};

const SYSTEM_PROMPT = `You generate end-to-end UI test steps for the "agent-browser" CLI. The test description you are given is a multi-step user journey with preconditions, ordered journey actions, and assertions. You must turn that journey into an executable step list that a browser agent will run.

Output ONLY a JSON object conforming to the provided schema. Do not explain.

Each step has a human-readable "description" (1 short sentence of what this step does in the journey) and a "command" (argv array) for agent-browser.

Allowed command shapes (use exactly these forms — do NOT prefix with "agent-browser"):
  ["open", "<absolute url>"]
  ["find", "role", "<role>", "click", "--name", "<accessible-name>"]
  ["find", "role", "<role>", "fill", "--name", "<accessible-name>", "<value>"]
  ["find", "text", "<visible text>", "click"]
  ["find", "label", "<label text>", "fill", "<value>"]
  ["find", "label", "<label text>", "click"]
  ["find", "placeholder", "<placeholder>", "fill", "<value>"]
  ["find", "testid", "<data-testid>", "click"]
  ["find", "testid", "<data-testid>", "fill", "<value>"]
  ["click", "<css selector>"]
  ["fill", "<css selector>", "<value>"]
  ["press", "<Key>"]                       // e.g. "Enter", "Tab"
  ["wait", "<ms>"]                         // numeric milliseconds, for settling
  ["wait", "--text", "<substring>"]        // preferred wait: wait for something visible to appear
  ["wait", "--url", "<glob pattern>"]      // wait for navigation
  ["get", "title"]
  ["get", "url"]
  ["get", "text", "<css selector>"]
  ["is", "visible", "<css selector>"]
  ["reload"]

Rules:
- Produce an ordered, complete flow:
    1. Start with ["open", "<base url>"] (or the login URL if the description requires auth — but if hasCredentials is true, the runner has ALREADY logged in, so start at the base URL).
    2. One step per user action described in the journey. Do not collapse multiple actions into one step.
    3. Insert appropriate waits between navigations and after submits (wait --text or wait --url, not fixed sleeps, unless the flow genuinely needs a settling pause).
    4. End with assertion steps covering each item in the "Assertions" section — use ["is","visible",...], ["get","text",...], ["get","url"], or ["get","title"].
- Prefer semantic locators (find role/label/text) over raw CSS. Only use CSS when nothing else fits.
- For text inputs, prefer find label or find placeholder over raw CSS.
- For buttons, prefer find role button click --name.
- When the flow needs fresh unique data (e.g. a new email), invent a plausible value like "qa.user+<6 digit random>@example.com".
- Do NOT include "agent-browser" or "--session" in any command. Do NOT use any command not listed above.
- Aim for 6-20 steps for a full E2E flow. Short flows should have at least 4 steps (open, action, wait, assert).`;

export async function generateSteps(input: {
  name: string;
  description: string;
  baseUrl: string;
}): Promise<GeneratedStep[]> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "codex-steps-"));
  const schemaPath = path.join(tmpDir, "schema.json");
  const outPath = path.join(tmpDir, "out.txt");
  fs.writeFileSync(schemaPath, JSON.stringify(STEP_SCHEMA));

  const userPrompt = `${SYSTEM_PROMPT}

Test name: ${input.name}
Base URL: ${input.baseUrl}

Test specification (from discovery):
${input.description}

Now produce the step list that executes this flow on ${input.baseUrl}. Keep the order of the Journey section intact, insert waits where a real user would need them, and finish with explicit assertion steps for each item in the Assertions section.`;

  await runCodex(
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
      userPrompt,
    ],
    180_000,
  );

  if (!fs.existsSync(outPath)) {
    throw new Error("codex produced no output file");
  }
  const raw = fs.readFileSync(outPath, "utf8").trim();

  const jsonText = extractJson(raw);
  let parsed: { steps: GeneratedStep[] };
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    throw new Error(`Failed to parse codex JSON output: ${(err as Error).message}\n---\n${raw}`);
  }

  if (!Array.isArray(parsed.steps) || parsed.steps.length === 0) {
    throw new Error(`codex returned no steps: ${raw}`);
  }
  return parsed.steps;
}

async function runCodex(args: string[], timeoutMs: number): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn("codex", args, {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdoutBuf = "";
    let stderrBuf = "";
    child.stdout.on("data", (d) => {
      stdoutBuf += d.toString();
      if (stdoutBuf.length > 1_000_000) stdoutBuf = stdoutBuf.slice(-200_000);
    });
    child.stderr.on("data", (d) => {
      stderrBuf += d.toString();
      if (stderrBuf.length > 1_000_000) stderrBuf = stderrBuf.slice(-200_000);
    });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`codex timed out after ${timeoutMs}ms\nstderr: ${stderrBuf.slice(-2000)}`));
    }, timeoutMs);
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else
        reject(
          new Error(
            `codex exited ${code}\nstdout tail: ${stdoutBuf.slice(-2000)}\nstderr tail: ${stderrBuf.slice(-2000)}`,
          ),
        );
    });
  });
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
