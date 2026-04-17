import { NextRequest, NextResponse } from "next/server";
import { getRun, listStepsForRun } from "@/lib/repos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const run = getRun(id);
  if (!run) return NextResponse.json({ error: "not found" }, { status: 404 });
  const steps = listStepsForRun(id);
  return NextResponse.json({ run, steps });
}
