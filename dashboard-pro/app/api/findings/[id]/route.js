import { NextResponse } from "next/server";
import { setFindingResolved } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request, { params }) {
  const body = await request.json().catch(() => ({}));
  const finding = setFindingResolved(Number(params.id), !!body.resolved);
  if (!finding) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ finding });
}
