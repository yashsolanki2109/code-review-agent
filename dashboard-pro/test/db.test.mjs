// Verifies the shared schema and the trickier aggregate SQL against Node's
// built-in SQLite (node:sqlite). better-sqlite3 exposes the same
// prepare().run()/get()/all() API, so passing here means the app SQL is sound.
// This test inserts its own data — the shipped database starts empty.
//
//   node --experimental-sqlite test/db.test.mjs
import { DatabaseSync } from "node:sqlite";
import { SCHEMA_SQL, overallScore } from "../lib/schema.js";

let failures = 0;
function check(name, cond) {
  console.log(`${cond ? "PASS" : "FAIL"}: ${name}`);
  if (!cond) failures++;
}

const db = new DatabaseSync(":memory:");
db.exec("PRAGMA foreign_keys = ON");
db.exec(SCHEMA_SQL);

check("fresh db has zero projects", db.prepare("SELECT COUNT(*) n FROM projects").get().n === 0);

// overallScore weighting (security x2)
check("overallScore weights security double",
  overallScore({ reusability: 100, standards: 100, security: 0, correctness: 100 }) === 60);

// create project + two review rounds + findings
const pid = db.prepare("INSERT INTO projects (name, repo) VALUES (?,?)").run("Svc", "me/svc").lastInsertRowid;
const c1 = db.prepare("INSERT INTO review_cycles (project_id, title, ref, round, status, verdict, overall, security) VALUES (?,?,?,?,?,?,?,?)")
  .run(pid, "Feature", "PR #1", 1, "changes_requested", "request_changes", 60, 40).lastInsertRowid;
const c2 = db.prepare("INSERT INTO review_cycles (project_id, title, ref, round, status, verdict, overall, security) VALUES (?,?,?,?,?,?,?,?)")
  .run(pid, "Feature", "PR #1", 2, "approved", "approve", 88, 90).lastInsertRowid;
db.prepare("INSERT INTO findings (cycle_id, dimension, severity, title) VALUES (?,?,?,?)").run(c1, "security", "critical", "SQLi");
db.prepare("INSERT INTO findings (cycle_id, dimension, severity, title, resolved) VALUES (?,?,?,?,1)").run(c1, "standards", "low", "nit");

check("two rounds kept for same PR",
  db.prepare("SELECT COUNT(*) n FROM review_cycles WHERE ref='PR #1'").get().n === 2);

// listProjects aggregate subqueries
const proj = db.prepare(
  `SELECT p.*,
    (SELECT COUNT(*) FROM review_cycles c WHERE c.project_id=p.id) AS cycleCount,
    (SELECT COUNT(*) FROM findings f JOIN review_cycles c ON c.id=f.cycle_id WHERE c.project_id=p.id AND f.resolved=0) AS openFindings,
    (SELECT ROUND(AVG(c.overall)) FROM review_cycles c WHERE c.project_id=p.id) AS avgScore
   FROM projects p WHERE p.id=?`
).get(pid);
check("project aggregate: 2 cycles", proj.cycleCount === 2);
check("project aggregate: 1 open finding", proj.openFindings === 1);
check("project aggregate: avg score = 74", proj.avgScore === 74);

// metrics aggregate
const m = db.prepare(
  `SELECT
    (SELECT COUNT(*) FROM projects WHERE status='active') AS activeProjects,
    (SELECT COUNT(*) FROM review_cycles WHERE status IN ('open','in_review')) AS openCycles,
    (SELECT COUNT(*) FROM findings WHERE resolved=0 AND severity IN ('critical','high')) AS blocking`
).get();
check("metrics: 1 active project", m.activeProjects === 1);
check("metrics: 1 blocking finding", m.blocking === 1);

// commit metadata is stored on the cycle
db.prepare("UPDATE review_cycles SET commit_sha=?, commit_message=? WHERE id=?")
  .run("abc123def4567890", "fix null deref in checkout", c2);
const wc = db.prepare("SELECT commit_sha, commit_message FROM review_cycles WHERE id=?").get(c2);
check("commit sha stored on cycle", wc.commit_sha === "abc123def4567890");
check("commit message stored on cycle", wc.commit_message === "fix null deref in checkout");

// checkpoint: getCheckpoint (null then set) and setCheckpoint round-trip
const cpBefore = db.prepare("SELECT last_reviewed_sha FROM projects WHERE repo=?").get("me/svc");
check("checkpoint starts null", cpBefore.last_reviewed_sha === null);
db.prepare("UPDATE projects SET last_reviewed_sha=? WHERE repo=?").run("abc123def4567890", "me/svc");
const cpAfter = db.prepare("SELECT last_reviewed_sha FROM projects WHERE repo=?").get("me/svc");
check("checkpoint advances to commit sha", cpAfter.last_reviewed_sha === "abc123def4567890");

// cascade delete
db.prepare("DELETE FROM projects WHERE id=?").run(pid);
check("cascade deletes cycles", db.prepare("SELECT COUNT(*) n FROM review_cycles").get().n === 0);
check("cascade deletes findings", db.prepare("SELECT COUNT(*) n FROM findings").get().n === 0);

console.log(failures === 0 ? "\nALL PASSED" : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
