import { NextRequest, NextResponse } from "next/server";
import { deleteTest, getTest, listRunsForTest } from "@/lib/repos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const test = getTest(id);
  if (!test) return NextResponse.json({ error: "not found" }, { status: 404 });
  const runs = listRunsForTest(id);
  return NextResponse.json({ test, runs });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  deleteTest(id);
  return NextResponse.json({ ok: true });
}
