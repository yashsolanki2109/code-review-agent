import { NextResponse } from "next/server";
import { listCycles, createCycle } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  const projectId = request.nextUrl.searchParams.get("projectId");
  return NextResponse.json({
    cycles: listCycles(projectId ? { projectId: Number(projectId) } : {}),
  });
}

export async function POST(request) {
  const body = await request.json().catch(() => null);
  if (!body || !body.project_id) {
    return NextResponse.json({ error: "project_id is required" }, { status: 400 });
  }
  return NextResponse.json({ cycle: createCycle(body) }, { status: 201 });
}
