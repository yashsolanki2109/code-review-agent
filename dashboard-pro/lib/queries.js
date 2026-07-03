import db from "./db.js";
import { overallScore } from "./schema.js";

/* ---------------- Projects ---------------- */

export function listProjects() {
  const rows = db
    .prepare(
      `SELECT p.*,
        (SELECT COUNT(*) FROM review_cycles c WHERE c.project_id = p.id) AS cycleCount,
        (SELECT COUNT(*) FROM findings f
           JOIN review_cycles c ON c.id = f.cycle_id
           WHERE c.project_id = p.id AND f.resolved = 0) AS openFindings,
        (SELECT ROUND(AVG(c.overall)) FROM review_cycles c WHERE c.project_id = p.id) AS avgScore,
        (SELECT MAX(c.started_at) FROM review_cycles c WHERE c.project_id = p.id) AS lastReviewAt
       FROM projects p
       ORDER BY p.status = 'archived', p.name`
    )
    .all();
  return rows;
}

export function getProject(id) {
  return db.prepare("SELECT * FROM projects WHERE id = ?").get(id);
}

export function createProject(data) {
  const info = db
    .prepare(
      "INSERT INTO projects (name, repo, branch, team, description, status) VALUES (?,?,?,?,?,?)"
    )
    .run(data.name, data.repo || "", data.branch || "", data.team || "", data.description || "", data.status || "active");
  return getProject(info.lastInsertRowid);
}

export function updateProject(id, data) {
  const cur = getProject(id);
  if (!cur) return null;
  db.prepare(
    "UPDATE projects SET name=?, repo=?, branch=?, team=?, description=?, status=? WHERE id=?"
  ).run(
    data.name ?? cur.name,
    data.repo ?? cur.repo,
    data.branch ?? cur.branch ?? "",
    data.team ?? cur.team,
    data.description ?? cur.description,
    data.status ?? cur.status,
    id
  );
  return getProject(id);
}

export function deleteProject(id) {
  return db.prepare("DELETE FROM projects WHERE id = ?").run(id).changes > 0;
}

/* ---------------- Review cycles ---------------- */

export function listCycles({ projectId } = {}) {
  const base = `SELECT c.*, p.name AS projectName, p.repo AS projectRepo,
      (SELECT COUNT(*) FROM findings f WHERE f.cycle_id = c.id) AS findingCount,
      (SELECT COUNT(*) FROM findings f WHERE f.cycle_id = c.id AND f.resolved = 0) AS openFindingCount
    FROM review_cycles c JOIN projects p ON p.id = c.project_id`;
  const rows = projectId
    ? db.prepare(base + " WHERE c.project_id = ? ORDER BY c.started_at DESC").all(projectId)
    : db.prepare(base + " ORDER BY c.started_at DESC").all();
  return rows;
}

export function getCycle(id) {
  const cycle = db
    .prepare(
      `SELECT c.*, p.name AS projectName, p.repo AS projectRepo
       FROM review_cycles c JOIN projects p ON p.id = c.project_id WHERE c.id = ?`
    )
    .get(id);
  if (!cycle) return null;
  cycle.findings = db
    .prepare("SELECT * FROM findings WHERE cycle_id = ? ORDER BY resolved, id")
    .all(id);
  return cycle;
}

export function createCycle(data) {
  const s = data.scores || {};
  const overall = data.overall ?? overallScore(s);
  const info = db
    .prepare(
      `INSERT INTO review_cycles
        (project_id, title, ref, commit_sha, commit_message, author, reviewer, round, status, verdict,
         overall, reusability, standards, security, correctness,
         files_reviewed, lines_added, lines_removed, completed_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    )
    .run(
      data.project_id,
      data.title || "Untitled review",
      data.ref || "",
      data.commit_sha || null,
      data.commit_message || null,
      data.author || "",
      data.reviewer || "",
      data.round || 1,
      data.status || "open",
      data.verdict || null,
      overall,
      s.reusability || 0,
      s.standards || 0,
      s.security || 0,
      s.correctness || 0,
      data.stats?.filesReviewed || 0,
      data.stats?.linesAdded || 0,
      data.stats?.linesRemoved || 0,
      data.status === "approved" || data.status === "changes_requested" ? new Date().toISOString() : null
    );
  const cycleId = info.lastInsertRowid;
  if (Array.isArray(data.findings)) {
    for (const f of data.findings) addFinding(cycleId, f);
  }
  return getCycle(cycleId);
}

export function updateCycle(id, data) {
  const cur = db.prepare("SELECT * FROM review_cycles WHERE id = ?").get(id);
  if (!cur) return null;
  const s = data.scores || {};
  const next = {
    title: data.title ?? cur.title,
    ref: data.ref ?? cur.ref,
    author: data.author ?? cur.author,
    reviewer: data.reviewer ?? cur.reviewer,
    round: data.round ?? cur.round,
    status: data.status ?? cur.status,
    verdict: data.verdict ?? cur.verdict,
    reusability: s.reusability ?? cur.reusability,
    standards: s.standards ?? cur.standards,
    security: s.security ?? cur.security,
    correctness: s.correctness ?? cur.correctness,
  };
  next.overall = overallScore(next);
  const completed =
    next.status === "approved" || next.status === "changes_requested"
      ? cur.completed_at || new Date().toISOString()
      : null;
  db.prepare(
    `UPDATE review_cycles SET title=?, ref=?, author=?, reviewer=?, round=?,
       status=?, verdict=?, overall=?, reusability=?, standards=?, security=?,
       correctness=?, completed_at=? WHERE id=?`
  ).run(
    next.title, next.ref, next.author, next.reviewer, next.round,
    next.status, next.verdict, next.overall, next.reusability, next.standards,
    next.security, next.correctness, completed, id
  );
  return getCycle(id);
}

export function deleteCycle(id) {
  return db.prepare("DELETE FROM review_cycles WHERE id = ?").run(id).changes > 0;
}

/* ---------------- Findings ---------------- */

export function addFinding(cycleId, f) {
  const info = db
    .prepare(
      `INSERT INTO findings (cycle_id, dimension, severity, file, line, title, detail, suggestion, resolved)
       VALUES (?,?,?,?,?,?,?,?,?)`
    )
    .run(
      cycleId,
      f.dimension || "standards",
      f.severity || "info",
      f.file || "",
      f.line || null,
      f.title || "Finding",
      f.detail || "",
      f.suggestion || "",
      f.resolved ? 1 : 0
    );
  return db.prepare("SELECT * FROM findings WHERE id = ?").get(info.lastInsertRowid);
}

export function listFindings({ resolved, severity } = {}) {
  let sql =
    `SELECT f.*, c.title AS cycleTitle, c.ref AS cycleRef, p.name AS projectName
     FROM findings f
     JOIN review_cycles c ON c.id = f.cycle_id
     JOIN projects p ON p.id = c.project_id`;
  const where = [];
  const params = [];
  if (resolved === 0 || resolved === 1) { where.push("f.resolved = ?"); params.push(resolved); }
  if (severity) { where.push("f.severity = ?"); params.push(severity); }
  if (where.length) sql += " WHERE " + where.join(" AND ");
  sql += " ORDER BY f.resolved, CASE f.severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END";
  return db.prepare(sql).all(...params);
}

export function setFindingResolved(id, resolved) {
  const info = db.prepare("UPDATE findings SET resolved = ? WHERE id = ?").run(resolved ? 1 : 0, id);
  if (info.changes === 0) return null;
  return db.prepare("SELECT * FROM findings WHERE id = ?").get(id);
}

/* ---------------- Agent log (live run progress) ---------------- */

export function addLogEntry({ run_id, level, repo, message }) {
  const info = db
    .prepare("INSERT INTO agent_log (run_id, level, repo, message) VALUES (?,?,?,?)")
    .run(run_id || null, level || "info", repo || null, String(message));
  // Keep the log bounded — only the most recent 1000 lines matter.
  db.prepare(
    "DELETE FROM agent_log WHERE id <= (SELECT MAX(id) FROM agent_log) - 1000"
  ).run();
  return db.prepare("SELECT * FROM agent_log WHERE id = ?").get(info.lastInsertRowid);
}

// afterId lets the UI poll incrementally: only lines it hasn't seen yet.
export function listLog({ afterId = 0, limit = 200 } = {}) {
  return db
    .prepare("SELECT * FROM agent_log WHERE id > ? ORDER BY id DESC LIMIT ?")
    .all(afterId, limit)
    .reverse();
}

export function clearLog() {
  return db.prepare("DELETE FROM agent_log").run().changes;
}

/* ---------------- Metrics ---------------- */

export function metrics() {
  const totals = db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM projects WHERE status='active') AS activeProjects,
        (SELECT COUNT(*) FROM review_cycles) AS totalCycles,
        (SELECT COUNT(*) FROM review_cycles WHERE status IN ('open','in_review')) AS openCycles,
        (SELECT ROUND(AVG(overall)) FROM review_cycles) AS avgOverall,
        (SELECT COUNT(*) FROM findings WHERE resolved = 0) AS openFindings,
        (SELECT COUNT(*) FROM findings WHERE resolved = 0 AND severity IN ('critical','high')) AS blockingFindings`
    )
    .get();

  const dimensions = db
    .prepare(
      `SELECT ROUND(AVG(reusability)) AS reusability, ROUND(AVG(standards)) AS standards,
              ROUND(AVG(security)) AS security, ROUND(AVG(correctness)) AS correctness
       FROM review_cycles`
    )
    .get();

  const severity = db
    .prepare("SELECT severity, COUNT(*) AS n FROM findings WHERE resolved = 0 GROUP BY severity")
    .all();

  const verdicts = db
    .prepare("SELECT verdict, COUNT(*) AS n FROM review_cycles WHERE verdict IS NOT NULL GROUP BY verdict")
    .all();

  const trend = db
    .prepare(
      "SELECT id, title, ref, overall, started_at FROM review_cycles ORDER BY started_at DESC LIMIT 12"
    )
    .all()
    .reverse();

  const leaderboard = db
    .prepare(
      `SELECT reviewer, COUNT(*) AS reviews, ROUND(AVG(overall)) AS avgScore
       FROM review_cycles WHERE reviewer IS NOT NULL AND reviewer <> ''
       GROUP BY reviewer ORDER BY reviews DESC`
    )
    .all();

  return { totals, dimensions, severity, verdicts, trend, leaderboard };
}

/* Used by the skill ingest endpoint: find a project by repo+branch or create it.
   branch '' means the repo's default branch — the same repo on two branches is
   two independent projects, each with its own checkpoint. */
export function findOrCreateProjectByRepo(repo, name, branch = "") {
  if (repo) {
    const existing = db
      .prepare("SELECT * FROM projects WHERE repo = ? AND IFNULL(branch,'') = ?")
      .get(repo, branch || "");
    if (existing) return existing;
  }
  const label = name || repo || "Imported project";
  return createProject({ name: branch ? `${label} (${branch})` : label, repo, branch });
}

/* ------------ Checkpoint (last reviewed commit per repo+branch) ------------ */

// Where should the agent resume for this repo+branch? Null sha if never reviewed.
export function getCheckpoint(repo, branch = "") {
  const p = db
    .prepare("SELECT id, last_reviewed_sha FROM projects WHERE repo = ? AND IFNULL(branch,'') = ?")
    .get(repo, branch || "");
  return {
    repo,
    branch: branch || "",
    projectId: p ? p.id : null,
    lastReviewedSha: p ? p.last_reviewed_sha || null : null,
  };
}

// Advance (or set) the checkpoint for a repo+branch to a given commit sha.
export function setCheckpoint(repo, branch, sha) {
  const info = db
    .prepare("UPDATE projects SET last_reviewed_sha = ? WHERE repo = ? AND IFNULL(branch,'') = ?")
    .run(sha, repo, branch || "");
  return info.changes > 0;
}
