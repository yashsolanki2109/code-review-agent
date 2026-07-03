import { NextResponse } from "next/server";
import { getProject, updateProject, deleteProject } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req, { params }) {
  const project = getProject(Number(params.id));
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ project });
}

export async function PATCH(request, { params }) {
  const body = await request.json().catch(() => ({}));
  const project = updateProject(Number(params.id), body);
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ project });
}

export async function DELETE(_req, { params }) {
  const ok = deleteProject(Number(params.id));
  if (!ok) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
