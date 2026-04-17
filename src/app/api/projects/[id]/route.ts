import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { deleteProject, getProject, listTests } from "@/lib/repos";
import { deleteProjectCredentials } from "@/lib/auth-vault";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const project = getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  const tests = listTests(id);
  return NextResponse.json({ project, tests });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const project = getProject(id);
  if (!project) return NextResponse.json({ ok: true });

  // Collect run IDs for this project's tests so we can remove artifacts
  const runIds = getDb()
    .prepare(
      `SELECT runs.id as id FROM runs
       INNER JOIN tests ON tests.id = runs.testId
       WHERE tests.projectId = ?`,
    )
    .all(id) as { id: string }[];

  if (project.hasCredentials) {
    await deleteProjectCredentials(id);
  }
  deleteProject(id);

  // Remove on-disk artifacts (screenshots + videos)
  const runsRoot = path.join(process.cwd(), "public", "runs");
  for (const { id: runId } of runIds) {
    const dir = path.join(runsRoot, runId);
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // best-effort
    }
  }

  return NextResponse.json({ ok: true, deletedRuns: runIds.length });
}
