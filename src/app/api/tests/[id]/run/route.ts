import { NextRequest, NextResponse } from "next/server";
import { getTest } from "@/lib/repos";
import { startRun } from "@/lib/runner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const test = getTest(id);
  if (!test) return NextResponse.json({ error: "not found" }, { status: 404 });
  try {
    const runId = await startRun(id);
    return NextResponse.json({ runId }, { status: 202 });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
