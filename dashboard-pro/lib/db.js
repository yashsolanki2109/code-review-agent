import Database from "better-sqlite3";
import path from "path";
import fs from "fs";
import { SCHEMA_SQL } from "./schema.js";

// Singleton so Next.js hot-reload doesn't open multiple connections.
let db = globalThis.__crDb;

if (!db) {
  const dataDir = path.join(process.cwd(), "data");
  fs.mkdirSync(dataDir, { recursive: true });
  db = new Database(path.join(dataDir, "app.db"));
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA_SQL);

  // Safe migrations for databases created before these columns existed.
  const addColumn = (table, col, def) => {
    try {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
    } catch {
      /* column already exists — ignore */
    }
  };
  addColumn("projects", "last_reviewed_sha", "TEXT");
  addColumn("projects", "branch", "TEXT NOT NULL DEFAULT ''");
  addColumn("review_cycles", "commit_sha", "TEXT");
  addColumn("review_cycles", "commit_message", "TEXT");

  // No seed data — the database starts empty. Add your projects from the UI.
  globalThis.__crDb = db;
}

export default db;
