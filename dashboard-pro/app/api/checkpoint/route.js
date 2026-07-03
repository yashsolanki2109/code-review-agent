import { NextResponse } from "next/server";
import { getCheckpoint, setCheckpoint, findOrCreateProjectByRepo } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/checkpoint?repo=owner/repo&branch=develop
// Tells the agent where to resume for that repo+branch (branch omitted/empty =
// default branch). lastReviewedSha is null on the first run (review only the
// latest commit); otherwise review commits after this sha.
export async function GET(request) {
  const repo = request.nextUrl.searchParams.get("repo");
  const branch = request.nextUrl.searchParams.get("branch") || "";
  if (!repo) return NextResponse.json({ error: "repo is required" }, { status: 400 });
  return NextResponse.json(getCheckpoint(repo, branch));
}

// PATCH /api/checkpoint  { repo, branch?, sha }
// Manually set/advance the checkpoint (the reviews endpoint also does this
// automatically per commit). Creates the project if it doesn't exist yet.
export async function PATCH(request) {
  const body = await request.json().catch(() => ({}));
  if (!body.repo) return NextResponse.json({ error: "repo is required" }, { status: 400 });
  const branch = body.branch || "";
  findOrCreateProjectByRepo(body.repo, body.repo, branch);
  setCheckpoint(body.repo, branch, body.sha || null);
  return NextResponse.json(getCheckpoint(body.repo, branch));
}
