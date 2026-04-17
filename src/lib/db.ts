import Database from "better-sqlite3";
import path from "node:path";
import fs from "node:fs";

const DATA_DIR = path.join(process.cwd(), "data");
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, "test-automation.db");

declare global {
  // eslint-disable-next-line no-var
  var __db: Database.Database | undefined;
}

export function getDb() {
  if (!global.__db) {
    const db = new Database(DB_PATH);
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    migrate(db);
    global.__db = db;
  }
  return global.__db;
}

function migrate(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      baseUrl TEXT NOT NULL,
      discoveryStatus TEXT NOT NULL DEFAULT 'pending',
      discoveryProgress INTEGER NOT NULL DEFAULT 0,
      discoveryTotal INTEGER NOT NULL DEFAULT 0,
      discoveryError TEXT,
      createdAt TEXT NOT NULL,
      startedAt TEXT,
      finishedAt TEXT
    );

    CREATE TABLE IF NOT EXISTS tests (
      id TEXT PRIMARY KEY,
      testId TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      baseUrl TEXT,
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY,
      testId TEXT NOT NULL,
      status TEXT NOT NULL,
      videoPath TEXT,
      errorMessage TEXT,
      createdAt TEXT NOT NULL,
      startedAt TEXT,
      finishedAt TEXT,
      FOREIGN KEY (testId) REFERENCES tests(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS steps (
      id TEXT PRIMARY KEY,
      runId TEXT NOT NULL,
      stepIndex INTEGER NOT NULL,
      command TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL,
      screenshotPath TEXT,
      output TEXT,
      errorMessage TEXT,
      startedAt TEXT,
      finishedAt TEXT,
      FOREIGN KEY (runId) REFERENCES runs(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_runs_testId ON runs(testId);
    CREATE INDEX IF NOT EXISTS idx_steps_runId ON steps(runId);
  `);

  // Add projectId column if missing
  const cols = db
    .prepare("PRAGMA table_info(tests)")
    .all() as { name: string }[];
  const hasProjectId = cols.some((c) => c.name === "projectId");
  if (!hasProjectId) {
    db.exec("ALTER TABLE tests ADD COLUMN projectId TEXT");
    db.exec("CREATE INDEX IF NOT EXISTS idx_tests_projectId ON tests(projectId)");
  }

  // Add auth columns to projects if missing
  const projCols = db
    .prepare("PRAGMA table_info(projects)")
    .all() as { name: string }[];
  const existingProjCols = new Set(projCols.map((c) => c.name));
  if (!existingProjCols.has("username")) {
    db.exec("ALTER TABLE projects ADD COLUMN username TEXT");
  }
  if (!existingProjCols.has("loginUrl")) {
    db.exec("ALTER TABLE projects ADD COLUMN loginUrl TEXT");
  }
  if (!existingProjCols.has("hasCredentials")) {
    db.exec("ALTER TABLE projects ADD COLUMN hasCredentials INTEGER NOT NULL DEFAULT 0");
  }
  if (!existingProjCols.has("pageMap")) {
    db.exec("ALTER TABLE projects ADD COLUMN pageMap TEXT");
  }
  if (!existingProjCols.has("featureInventory")) {
    db.exec("ALTER TABLE projects ADD COLUMN featureInventory TEXT");
  }
  if (!existingProjCols.has("discoveryPhase")) {
    db.exec("ALTER TABLE projects ADD COLUMN discoveryPhase TEXT");
  }

  // Backfill orphan tests into a default project
  const orphans = db
    .prepare("SELECT COUNT(*) as c FROM tests WHERE projectId IS NULL")
    .get() as { c: number };
  if (orphans.c > 0) {
    const defaultProject = db
      .prepare("SELECT id FROM projects WHERE name = 'Default project' LIMIT 1")
      .get() as { id: string } | undefined;
    const pid = defaultProject?.id ?? "default-project";
    if (!defaultProject) {
      db.prepare(
        `INSERT INTO projects (id, name, baseUrl, discoveryStatus, discoveryProgress, discoveryTotal, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(pid, "Default project", "https://example.com", "ready", 0, 0, new Date().toISOString());
    }
    db.prepare("UPDATE tests SET projectId = ? WHERE projectId IS NULL").run(pid);
  }
}

export type ProjectRow = {
  id: string;
  name: string;
  baseUrl: string;
  discoveryStatus: "pending" | "discovering" | "ready" | "failed";
  discoveryProgress: number;
  discoveryTotal: number;
  discoveryError: string | null;
  username: string | null;
  loginUrl: string | null;
  hasCredentials: number;
  pageMap: string | null;
  featureInventory: string | null;
  discoveryPhase: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
};

export type TestRow = {
  id: string;
  testId: string;
  name: string;
  description: string;
  baseUrl: string | null;
  projectId: string | null;
  createdAt: string;
};

export type RunRow = {
  id: string;
  testId: string;
  status: "pending" | "running" | "passed" | "failed";
  videoPath: string | null;
  errorMessage: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
};

export type StepRow = {
  id: string;
  runId: string;
  stepIndex: number;
  command: string;
  description: string;
  status: "pending" | "running" | "passed" | "failed";
  screenshotPath: string | null;
  output: string | null;
  errorMessage: string | null;
  startedAt: string | null;
  finishedAt: string | null;
};
