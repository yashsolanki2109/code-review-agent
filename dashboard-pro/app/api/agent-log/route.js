import { NextResponse } from "next/server";
import { addLogEntry, listLog, clearLog } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/agent-log?after=<id>&limit=200
// Returns log lines newer than `after` (0 = everything, capped at `limit`).
// The dashboard polls this with the last id it has seen.
export async function GET(request) {
  const afterId = Number(request.nextUrl.searchParams.get("after")) || 0;
  const limit = Math.min(Number(request.nextUrl.searchParams.get("limit")) || 200, 500);
  const entries = listLog({ afterId, limit });
  return NextResponse.json({ entries, lastId: entries.length ? entries[entries.length - 1].id : afterId });
}

// POST /api/agent-log  { message, level?, repo?, run_id? }
// The agent posts a line here at each step so the dashboard shows live progress.
export async function POST(request) {
  const body = await request.json().catch(() => null);
  if (!body || !body.message) {
    return NextResponse.json({ error: "message is required" }, { status: 400 });
  }
  return NextResponse.json({ entry: addLogEntry(body) }, { status: 201 });
}

// DELETE /api/agent-log — clear the log from the UI.
export async function DELETE() {
  return NextResponse.json({ cleared: clearLog() });
}
