import { NextRequest, NextResponse } from "next/server";
import { getProject } from "@/lib/repos";
import { startDiscovery } from "@/lib/discovery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const project = getProject(id);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  await startDiscovery(id);
  return NextResponse.json({ ok: true }, { status: 202 });
}
