import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ab } from "./agent-browser";
import { loginIfCredentials } from "./auth-vault";
import {
  createTest,
  getProject,
  updateProject,
} from "./repos";

const activeDiscoveries = new Set<string>();

export function isDiscovering(projectId: string) {
  return activeDiscoveries.has(projectId);
}

export async function startDiscovery(projectId: string): Promise<void> {
  const project = getProject(projectId);
  if (!project) throw new Error(`Project not found: ${projectId}`);
  if (activeDiscoveries.has(projectId)) return;
  activeDiscoveries.add(projectId);
  runDiscovery(projectId).finally(() => activeDiscoveries.delete(projectId));
}

async function runDiscovery(projectId: string) {
  const project = getProject(projectId);
  if (!project) return;

  const session = `discover-${projectId}`;
  updateProject(projectId, {
    discoveryStatus: "discovering",
    discoveryProgress: 0,
    discoveryTotal: 0,
    discoveryError: null,
    startedAt: new Date().toISOString(),
  });

  try {
    // 1. If credentials are stored, log in before crawling
    if (project.hasCredentials) {
      await ab(session, ["open", project.loginUrl ?? project.baseUrl], {
        timeoutMs: 30_000,
      });
      try {
        await loginIfCredentials(session, project);
      } catch (err) {
        throw new Error(`auth login failed: ${(err as Error).message}`);
      }
    }

    // 2. Crawl base URL + up to 3 linked pages for a snapshot corpus
    const pages = await crawl(session, project.baseUrl);

    // 2. Ask codex to propose test cases from the snapshots
    const proposals = await proposeTestCases({
      projectName: project.name,
      baseUrl: project.baseUrl,
      pages,
    });

    updateProject(projectId, {
      discoveryTotal: proposals.length,
      discoveryProgress: 0,
    });

    // 3. Create test rows one at a time so UI can see progress
    for (let i = 0; i < proposals.length; i++) {
      const p = proposals[i];
      createTest({
        projectId,
        name: p.name,
        description: formatDescription(p),
        baseUrl: project.baseUrl,
      });
      updateProject(projectId, { discoveryProgress: i + 1 });
    }

    updateProject(projectId, {
      discoveryStatus: "ready",
      finishedAt: new Date().toISOString(),
    });
  } catch (err) {
    updateProject(projectId, {
      discoveryStatus: "failed",
      discoveryError: (err as Error).message.slice(0, 4000),
      finishedAt: new Date().toISOString(),
    });
  } finally {
    try {
      await ab(session, ["close"], { timeoutMs: 15_000 });
    } catch {
      // ignore
    }
  }
}

async function crawl(
  session: string,
  baseUrl: string,
): Promise<{ url: string; title: string; snapshot: string }[]> {
  const pages: { url: string; title: string; snapshot: string }[] = [];
  const seen = new Set<string>();

  await ab(session, ["open", baseUrl], { timeoutMs: 30_000 });
  await capturePage(session, baseUrl, pages, seen);

  // Pull links from the base page (interactive snapshot with URLs)
  const { stdout: linksStdout } = await ab(
    session,
    ["snapshot", "-i", "--urls", "-c"],
    { timeoutMs: 30_000 },
  );

  const baseHost = safeHost(baseUrl);
  const candidateLinks = extractLinks(linksStdout, baseHost, baseUrl).slice(0, 10);

  for (const link of candidateLinks) {
    if (pages.length >= 6) break;
    if (seen.has(canonical(link))) continue;
    try {
      await ab(session, ["open", link], { timeoutMs: 30_000 });
      await capturePage(session, link, pages, seen);
    } catch {
      // skip broken pages
    }
  }

  return pages;
}

async function capturePage(
  session: string,
  url: string,
  pages: { url: string; title: string; snapshot: string }[],
  seen: Set<string>,
) {
  const key = canonical(url);
  if (seen.has(key)) return;
  seen.add(key);
  const { stdout: titleOut } = await ab(session, ["get", "title"], { timeoutMs: 15_000 });
  const { stdout: snapOut } = await ab(session, ["snapshot", "-i", "-c"], {
    timeoutMs: 30_000,
  });
  pages.push({
    url,
    title: titleOut.trim(),
    snapshot: snapOut.trim().slice(0, 30_000),
  });
}

function extractLinks(snapshotText: string, baseHost: string, baseUrl: string): string[] {
  const urls = new Set<string>();
  // snapshot --urls format: shows `link "Name" [ref=@eN] -> https://...`
  const matches = snapshotText.matchAll(/https?:\/\/[^\s"'<>)]+/g);
  for (const m of matches) {
    try {
      const url = new URL(m[0]);
      if (!url.host.includes(baseHost) && !baseHost.includes(url.host)) continue;
      if (/\.(png|jpg|jpeg|svg|gif|ico|css|js|woff2?|pdf)($|\?)/i.test(url.pathname)) continue;
      if (url.href === baseUrl) continue;
      urls.add(url.href);
    } catch {
      // skip
    }
  }
  return [...urls];
}

function safeHost(urlStr: string): string {
  try {
    return new URL(urlStr).host;
  } catch {
    return "";
  }
}

function canonical(u: string): string {
  try {
    const url = new URL(u);
    url.hash = "";
    return url.href.replace(/\/$/, "");
  } catch {
    return u;
  }
}

type Proposal = {
  name: string;
  category: string;
  preconditions: string;
  journey: string[];
  assertions: string[];
  description: string;
};

function formatDescription(p: Proposal): string {
  const lines: string[] = [];
  lines.push(`Category: ${p.category}`);
  lines.push(`Preconditions: ${p.preconditions}`);
  lines.push("");
  lines.push("Journey:");
  p.journey.forEach((step, i) => lines.push(`  ${i + 1}. ${step}`));
  lines.push("");
  lines.push("Assertions:");
  p.assertions.forEach((a) => lines.push(`  - ${a}`));
  lines.push("");
  lines.push("Summary:");
  lines.push(p.description);
  return lines.join("\n");
}

const PROPOSAL_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["tests"],
  properties: {
    tests: {
      type: "array",
      minItems: 4,
      maxItems: 15,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "category", "preconditions", "journey", "assertions", "description"],
        properties: {
          name: { type: "string", minLength: 8, maxLength: 120 },
          category: {
            type: "string",
            enum: [
              "authentication",
              "navigation",
              "primary_flow",
              "form_validation",
              "crud",
              "permissions",
              "error_handling",
              "edge_case",
            ],
          },
          preconditions: { type: "string", minLength: 4, maxLength: 400 },
          journey: {
            type: "array",
            minItems: 3,
            maxItems: 15,
            items: { type: "string", minLength: 6, maxLength: 240 },
          },
          assertions: {
            type: "array",
            minItems: 1,
            maxItems: 10,
            items: { type: "string", minLength: 6, maxLength: 240 },
          },
          description: { type: "string", minLength: 40, maxLength: 2000 },
        },
      },
    },
  },
};

const PROPOSAL_PROMPT = `You are a senior QA engineer authoring end-to-end UI test cases for a web app. You have been shown accessibility-tree snapshots of several pages. Produce a set of *multi-step user journey* tests, not single-assertion smoke checks.

Each test MUST represent a realistic user flow composed of 3-15 concrete actions (navigate, click, fill, submit, wait), followed by 1-10 observable assertions. Think in scenarios a real user would perform end-to-end — NOT "page has a button" style checks.

Rules:
- Output ONLY JSON matching the provided schema. Do not explain.
- 4-12 tests is typical. Quality > quantity.
- Cover a mix of categories: authentication, navigation, primary_flow, form_validation, crud, permissions, error_handling, edge_case. Do not propose 6 tests all in the same category.
- "name": concise, imperative title describing the full journey (e.g. "User signs up, completes onboarding, and creates first project").
- "category": one of the enum values.
- "preconditions": what state the app must be in (logged-out, on dashboard, seeded with demo data, etc.).
- "journey": ordered list of user-visible actions. Each item is one thing the user does. Use concrete labels/names from the snapshot (e.g. "Click the 'Sign up' link in the top nav", "Fill the 'Work email' field with a valid unused address").
- "assertions": observable outcomes after the journey. Each item is one thing a reviewer would check (e.g. "URL changes to /dashboard", "Toast with text 'Project created' appears", "A new row named 'Acme Inc' is visible in the projects table").
- "description": prose summary suitable for another agent to regenerate the steps — include precondition, the main journey in natural language, and what success looks like. 3-6 sentences.
- Prefer observable-from-outside behavior. Do not assume implementation details.
- Write actions referring to real elements you can see in the snapshot (labels, button names, headings). If a flow needs data that is not visible, describe what plausible value to use (e.g. "a new email like test+<rand>@example.com").`;

async function proposeTestCases(args: {
  projectName: string;
  baseUrl: string;
  pages: { url: string; title: string; snapshot: string }[];
}): Promise<Proposal[]> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "codex-discover-"));
  const schemaPath = path.join(tmpDir, "schema.json");
  const outPath = path.join(tmpDir, "out.txt");
  fs.writeFileSync(schemaPath, JSON.stringify(PROPOSAL_SCHEMA));

  const pagesText = args.pages
    .map(
      (p, i) =>
        `### Page ${i + 1}: ${p.title || "(no title)"}\nURL: ${p.url}\nSnapshot:\n${p.snapshot}`,
    )
    .join("\n\n");

  const prompt = `${PROPOSAL_PROMPT}

Application: ${args.projectName}
Base URL: ${args.baseUrl}
Pages discovered: ${args.pages.length}

${pagesText}`;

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
      prompt,
    ],
    240_000,
  );

  if (!fs.existsSync(outPath)) {
    throw new Error("codex produced no output file during discovery");
  }
  const raw = fs.readFileSync(outPath, "utf8").trim();
  const jsonText = extractJson(raw);
  const parsed = JSON.parse(jsonText) as { tests: Proposal[] };
  if (!Array.isArray(parsed.tests) || parsed.tests.length === 0) {
    throw new Error(`codex returned no tests: ${raw.slice(0, 400)}`);
  }
  return parsed.tests;
}

async function runCodex(args: string[], timeoutMs: number): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn("codex", args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderrBuf = "";
    child.stderr.on("data", (d) => {
      stderrBuf += d.toString();
      if (stderrBuf.length > 500_000) stderrBuf = stderrBuf.slice(-100_000);
    });
    child.stdout.on("data", () => {});
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`codex discovery timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`codex discovery exited ${code}\n${stderrBuf.slice(-1000)}`));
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
