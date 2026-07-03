import { NextResponse } from "next/server";
import { getCycle, updateCycle, deleteCycle } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req, { params }) {
  const cycle = getCycle(Number(params.id));
  if (!cycle) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ cycle });
}

export async function PATCH(request, { params }) {
  const body = await request.json().catch(() => ({}));
  const cycle = updateCycle(Number(params.id), body);
  if (!cycle) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ cycle });
}

export async function DELETE(_req, { params }) {
  const ok = deleteCycle(Number(params.id));
  if (!ok) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
