// Shared schema + seed. Used by the app (better-sqlite3) AND the test
// (node:sqlite) so both run against identical SQL.

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS projects (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  name              TEXT NOT NULL,
  repo              TEXT,
  branch            TEXT NOT NULL DEFAULT '',        -- '' = repo's default branch
  team              TEXT,
  description       TEXT,
  status            TEXT NOT NULL DEFAULT 'active',   -- active | archived
  last_reviewed_sha TEXT,                             -- checkpoint: last commit reviewed
  created_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS review_cycles (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id     INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title          TEXT NOT NULL,
  ref            TEXT,                            -- PR number / branch / short sha
  commit_sha     TEXT,                            -- full commit sha reviewed
  commit_message TEXT,                            -- commit subject line
  author         TEXT,
  reviewer       TEXT,
  round          INTEGER NOT NULL DEFAULT 1,
  status         TEXT NOT NULL DEFAULT 'open',    -- open | in_review | changes_requested | approved
  verdict        TEXT,                            -- approve | comment | request_changes
  overall        INTEGER DEFAULT 0,
  reusability    INTEGER DEFAULT 0,
  standards      INTEGER DEFAULT 0,
  security       INTEGER DEFAULT 0,
  correctness    INTEGER DEFAULT 0,
  files_reviewed INTEGER DEFAULT 0,
  lines_added    INTEGER DEFAULT 0,
  lines_removed  INTEGER DEFAULT 0,
  started_at     TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at   TEXT
);

CREATE TABLE IF NOT EXISTS findings (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  cycle_id    INTEGER NOT NULL REFERENCES review_cycles(id) ON DELETE CASCADE,
  dimension   TEXT NOT NULL,                      -- reusability | standards | security | correctness
  severity    TEXT NOT NULL,                      -- critical | high | medium | low | info
  file        TEXT,
  line        INTEGER,
  title       TEXT NOT NULL,
  detail      TEXT,
  suggestion  TEXT,
  resolved    INTEGER NOT NULL DEFAULT 0,         -- 0 | 1
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS agent_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id     TEXT,                                -- groups lines of one agent run
  level      TEXT NOT NULL DEFAULT 'info',        -- info | warn | error | success
  repo       TEXT,                                -- owner/repo the line relates to
  message    TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cycles_project ON review_cycles(project_id);
CREATE INDEX IF NOT EXISTS idx_findings_cycle ON findings(cycle_id);
CREATE INDEX IF NOT EXISTS idx_agent_log_id ON agent_log(id);
`;

// Weighted health score, security counted double.
export function overallScore(s) {
  return Math.round(
    ((s.reusability || 0) + (s.standards || 0) + 2 * (s.security || 0) + (s.correctness || 0)) / 5
  );
}
