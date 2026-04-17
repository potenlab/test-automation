import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createProject, listProjects, updateProject, getProject } from "@/lib/repos";
import { startDiscovery } from "@/lib/discovery";
import { syncProjectCredentials } from "@/lib/auth-vault";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CreateSchema = z
  .object({
    name: z.string().min(1).max(200),
    baseUrl: z.string().url(),
    username: z.string().max(200).optional().nullable(),
    password: z.string().max(500).optional().nullable(),
    loginUrl: z.string().url().optional().nullable(),
  })
  .refine(
    (v) =>
      (!v.username && !v.password) || (!!v.username && !!v.password),
    { message: "username and password must be provided together" },
  );

export async function GET() {
  return NextResponse.json({ projects: listProjects() });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = CreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const project = createProject({
    name: parsed.data.name,
    baseUrl: parsed.data.baseUrl,
  });

  // Store credentials in the agent-browser auth vault (encrypted at rest)
  if (parsed.data.username && parsed.data.password) {
    const loginUrl = parsed.data.loginUrl ?? parsed.data.baseUrl;
    try {
      await syncProjectCredentials(getProject(project.id)!, {
        username: parsed.data.username,
        password: parsed.data.password,
        loginUrl,
      });
    } catch (err) {
      updateProject(project.id, {
        discoveryStatus: "failed",
        discoveryError: `Failed to store credentials: ${(err as Error).message}`,
      });
      return NextResponse.json(
        {
          project: getProject(project.id),
          warning: `Credentials not saved: ${(err as Error).message}`,
        },
        { status: 201 },
      );
    }
  }

  // Kick off discovery in the background (uses credentials if present)
  startDiscovery(project.id).catch(() => {
    /* error captured in DB */
  });
  return NextResponse.json({ project: getProject(project.id) }, { status: 201 });
}
