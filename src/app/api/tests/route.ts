import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createTest, listTests, getProject } from "@/lib/repos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CreateSchema = z.object({
  projectId: z.string().min(1),
  name: z.string().min(1).max(200),
  description: z.string().min(1).max(4000),
  baseUrl: z.string().url().optional().nullable(),
});

export async function GET(req: NextRequest) {
  const projectId = req.nextUrl.searchParams.get("projectId") ?? undefined;
  return NextResponse.json({ tests: listTests(projectId) });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = CreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const project = getProject(parsed.data.projectId);
  if (!project) {
    return NextResponse.json({ error: "project not found" }, { status: 404 });
  }
  const test = createTest({
    projectId: project.id,
    name: parsed.data.name,
    description: parsed.data.description,
    baseUrl: parsed.data.baseUrl ?? project.baseUrl,
  });
  return NextResponse.json({ test }, { status: 201 });
}
