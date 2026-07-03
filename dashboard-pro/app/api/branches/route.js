import { NextResponse } from "next/server";
import { execFile } from "child_process";
import { promisify } from "util";

const run = promisify(execFile);

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/branches?repo=owner/repo (or a full git URL)
// Lists the repo's remote branches via `git ls-remote` (no clone needed) and
// reports which one is the default (HEAD). Used by the project form to offer
// a branch dropdown. Private repos work if this machine's git has credentials.
export async function GET(request) {
  const repo = request.nextUrl.searchParams.get("repo")?.trim();
  if (!repo) return NextResponse.json({ error: "repo is required" }, { status: 400 });

  const url = /^(https?:\/\/|git@)/.test(repo) ? repo : `https://github.com/${repo}.git`;

  try {
    const { stdout } = await run(
      "git",
      ["ls-remote", "--symref", url, "HEAD", "refs/heads/*"],
      // GIT_TERMINAL_PROMPT=0: fail fast instead of hanging on a credential prompt.
      { timeout: 15000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } }
    );

    let defaultBranch = "";
    const branches = [];
    for (const line of stdout.split("\n")) {
      const symref = line.match(/^ref:\s+refs\/heads\/(\S+)\s+HEAD$/);
      if (symref) {
        defaultBranch = symref[1];
        continue;
      }
      const m = line.match(/\trefs\/heads\/(.+)$/);
      if (m) branches.push(m[1].trim());
    }
    branches.sort((a, b) => a.localeCompare(b));
    return NextResponse.json({ repo, defaultBranch, branches });
  } catch (e) {
    return NextResponse.json(
      { error: "could not list branches (repo not found, private, or git unavailable)", branches: [] },
      { status: 502 }
    );
  }
}
