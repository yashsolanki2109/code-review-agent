import { NextResponse } from "next/server";
import db from "@/lib/db";
import { findOrCreateProjectByRepo, createCycle, setCheckpoint } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Ingest a per-commit review result produced by the code-reviewer skill.
// Maps it to a project (matched/created by repo) + a new review cycle + findings,
// stores the commit sha/message, and advances the repo checkpoint so the next
// run resumes after this commit.
export async function POST(request) {
  const body = await request.json().catch(() => null);
  if (!body || !body.scores || !body.verdict) {
    return NextResponse.json(
      { error: "Missing required fields: scores, verdict" },
      { status: 400 }
    );
  }

  const repo = body.source?.repo;
  const branch = body.source?.branch || "";
  const project = findOrCreateProjectByRepo(repo, repo, branch);

  const sha = body.commit_sha || null;
  const shortSha = sha ? sha.slice(0, 7) : null;
  const ref = body.source?.ref || shortSha || body.title || "review";

  // Same ref reviewed again -> new round (keeps history). Commits are unique,
  // so each commit is naturally round 1.
  const prevRound = db
    .prepare("SELECT MAX(round) AS r FROM review_cycles WHERE project_id = ? AND ref = ?")
    .get(project.id, ref).r;

  const statusFromVerdict = {
    approve: "approved",
    request_changes: "changes_requested",
    comment: "in_review",
  };

  const cycle = createCycle({
    project_id: project.id,
    title: body.title || body.commit_message || "Imported review",
    ref,
    commit_sha: sha,
    commit_message: body.commit_message || null,
    author: body.author || "unknown",
    reviewer: body.reviewer || "code-reviewer agent",
    round: (prevRound || 0) + 1,
    status: statusFromVerdict[body.verdict] || "open",
    verdict: body.verdict,
    scores: body.scores,
    overall: body.scores.overall,
    stats: body.stats,
    findings: body.findings,
  });

  // Advance the checkpoint to this commit.
  let checkpoint = null;
  if (repo && sha) {
    setCheckpoint(repo, branch, sha);
    checkpoint = sha;
  }

  return NextResponse.json({ ok: true, project, cycle, checkpoint }, { status: 201 });
}
