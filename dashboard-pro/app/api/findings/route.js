import { NextResponse } from "next/server";
import { listFindings, addFinding } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  const sp = request.nextUrl.searchParams;
  const resolvedParam = sp.get("resolved");
  const opts = {};
  if (resolvedParam === "0" || resolvedParam === "1") opts.resolved = Number(resolvedParam);
  if (sp.get("severity")) opts.severity = sp.get("severity");
  return NextResponse.json({ findings: listFindings(opts) });
}

export async function POST(request) {
  const body = await request.json().catch(() => null);
  if (!body || !body.cycle_id || !body.title) {
    return NextResponse.json({ error: "cycle_id and title are required" }, { status: 400 });
  }
  return NextResponse.json({ finding: addFinding(Number(body.cycle_id), body) }, { status: 201 });
}
