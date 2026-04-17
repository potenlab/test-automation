import { nanoid } from "nanoid";
import {
  getDb,
  type ProjectRow,
  type RunRow,
  type StepRow,
  type TestRow,
} from "./db";

export function listProjects(): (ProjectRow & {
  testCount: number;
  pageCount: number;
  featureCount: number;
})[] {
  const db = getDb();
  const projects = db
    .prepare("SELECT * FROM projects ORDER BY createdAt DESC")
    .all() as ProjectRow[];
  const countStmt = db.prepare("SELECT COUNT(*) as c FROM tests WHERE projectId = ?");
  return projects.map((p) => ({
    ...p,
    testCount: (countStmt.get(p.id) as { c: number }).c,
    pageCount: safeLen(p.pageMap),
    featureCount: safeLen(p.featureInventory),
  }));
}

function safeLen(jsonText: string | null): number {
  if (!jsonText) return 0;
  try {
    const parsed = JSON.parse(jsonText);
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

export function getProject(id: string): ProjectRow | null {
  return (
    (getDb().prepare("SELECT * FROM projects WHERE id = ?").get(id) as ProjectRow) ??
    null
  );
}

export function createProject(input: { name: string; baseUrl: string }): ProjectRow {
  const db = getDb();
  const row: ProjectRow = {
    id: nanoid(),
    name: input.name,
    baseUrl: input.baseUrl,
    discoveryStatus: "pending",
    discoveryProgress: 0,
    discoveryTotal: 0,
    discoveryError: null,
    username: null,
    loginUrl: null,
    hasCredentials: 0,
    pageMap: null,
    featureInventory: null,
    discoveryPhase: null,
    createdAt: new Date().toISOString(),
    startedAt: null,
    finishedAt: null,
  };
  db.prepare(
    `INSERT INTO projects (id, name, baseUrl, discoveryStatus, discoveryProgress, discoveryTotal, discoveryError, username, loginUrl, hasCredentials, pageMap, featureInventory, discoveryPhase, createdAt, startedAt, finishedAt)
     VALUES (@id, @name, @baseUrl, @discoveryStatus, @discoveryProgress, @discoveryTotal, @discoveryError, @username, @loginUrl, @hasCredentials, @pageMap, @featureInventory, @discoveryPhase, @createdAt, @startedAt, @finishedAt)`,
  ).run(row);
  return row;
}

export function updateProject(id: string, patch: Partial<ProjectRow>) {
  const fields = Object.keys(patch);
  if (fields.length === 0) return;
  const sets = fields.map((f) => `${f} = @${f}`).join(", ");
  getDb().prepare(`UPDATE projects SET ${sets} WHERE id = @id`).run({ id, ...patch });
}

export function deleteProject(id: string) {
  getDb().prepare("DELETE FROM projects WHERE id = ?").run(id);
  getDb().prepare("DELETE FROM tests WHERE projectId = ?").run(id);
}

export function listTests(projectId?: string): (TestRow & { lastRun: RunRow | null })[] {
  const db = getDb();
  const tests = projectId
    ? (db
        .prepare("SELECT * FROM tests WHERE projectId = ? ORDER BY testId ASC")
        .all(projectId) as TestRow[])
    : (db.prepare("SELECT * FROM tests ORDER BY createdAt DESC").all() as TestRow[]);
  const getLastRun = db.prepare(
    "SELECT * FROM runs WHERE testId = ? ORDER BY createdAt DESC LIMIT 1",
  );
  return tests.map((t) => ({
    ...t,
    lastRun: (getLastRun.get(t.id) as RunRow | undefined) ?? null,
  }));
}

export function getTest(id: string): TestRow | null {
  return (getDb().prepare("SELECT * FROM tests WHERE id = ?").get(id) as TestRow) ?? null;
}

export function createTest(input: {
  projectId: string;
  name: string;
  description: string;
  baseUrl?: string | null;
}): TestRow {
  const db = getDb();
  const id = nanoid();
  const count = (
    db
      .prepare("SELECT COUNT(*) as c FROM tests WHERE projectId = ?")
      .get(input.projectId) as { c: number }
  ).c;
  const testId = `TC${String(count + 1).padStart(3, "0")}`;
  const row: TestRow = {
    id,
    testId,
    name: input.name,
    description: input.description,
    baseUrl: input.baseUrl ?? null,
    projectId: input.projectId,
    createdAt: new Date().toISOString(),
  };
  db.prepare(
    `INSERT INTO tests (id, testId, name, description, baseUrl, projectId, createdAt)
     VALUES (@id, @testId, @name, @description, @baseUrl, @projectId, @createdAt)`,
  ).run(row);
  return row;
}

export function deleteTest(id: string) {
  getDb().prepare("DELETE FROM tests WHERE id = ?").run(id);
}

export function createRun(testId: string): RunRow {
  const db = getDb();
  const row: RunRow = {
    id: nanoid(),
    testId,
    status: "pending",
    videoPath: null,
    errorMessage: null,
    createdAt: new Date().toISOString(),
    startedAt: null,
    finishedAt: null,
  };
  db.prepare(
    `INSERT INTO runs (id, testId, status, videoPath, errorMessage, createdAt, startedAt, finishedAt)
     VALUES (@id, @testId, @status, @videoPath, @errorMessage, @createdAt, @startedAt, @finishedAt)`,
  ).run(row);
  return row;
}

export function updateRun(id: string, patch: Partial<RunRow>) {
  const db = getDb();
  const fields = Object.keys(patch);
  if (fields.length === 0) return;
  const sets = fields.map((f) => `${f} = @${f}`).join(", ");
  db.prepare(`UPDATE runs SET ${sets} WHERE id = @id`).run({ id, ...patch });
}

export function getRun(id: string): RunRow | null {
  return (getDb().prepare("SELECT * FROM runs WHERE id = ?").get(id) as RunRow) ?? null;
}

export function listRunsForTest(testId: string): RunRow[] {
  return getDb()
    .prepare("SELECT * FROM runs WHERE testId = ? ORDER BY createdAt DESC")
    .all(testId) as RunRow[];
}

export function createStep(input: {
  runId: string;
  stepIndex: number;
  command: string;
  description: string;
}): StepRow {
  const db = getDb();
  const row: StepRow = {
    id: nanoid(),
    runId: input.runId,
    stepIndex: input.stepIndex,
    command: input.command,
    description: input.description,
    status: "pending",
    screenshotPath: null,
    output: null,
    errorMessage: null,
    startedAt: null,
    finishedAt: null,
  };
  db.prepare(
    `INSERT INTO steps (id, runId, stepIndex, command, description, status, screenshotPath, output, errorMessage, startedAt, finishedAt)
     VALUES (@id, @runId, @stepIndex, @command, @description, @status, @screenshotPath, @output, @errorMessage, @startedAt, @finishedAt)`,
  ).run(row);
  return row;
}

export function updateStep(id: string, patch: Partial<StepRow>) {
  const db = getDb();
  const fields = Object.keys(patch);
  if (fields.length === 0) return;
  const sets = fields.map((f) => `${f} = @${f}`).join(", ");
  db.prepare(`UPDATE steps SET ${sets} WHERE id = @id`).run({ id, ...patch });
}

export function listStepsForRun(runId: string): StepRow[] {
  return getDb()
    .prepare("SELECT * FROM steps WHERE runId = ? ORDER BY stepIndex ASC")
    .all(runId) as StepRow[];
}
