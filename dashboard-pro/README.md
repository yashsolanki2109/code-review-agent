# Code Review Console (Pro)

A professional, single-page dashboard for managing code-review projects and
tracking every review cycle over time. Backed by SQLite, so all history is kept.

## What you can do

- **Projects** — add, edit, archive, and delete projects (name, repo, team, description).
- **Review cycles** — log every review round per project (author, reviewer, status,
  verdict, per-dimension scores). Re-reviews of the same PR are kept as new rounds,
  so you get the full history.
- **Findings** — track issues across reusability, standards, security, and
  correctness; filter by severity, resolve/reopen as you fix them.
- **Metrics & trends** — overall health score, dimension averages, open/blocking
  findings, score trend, verdict breakdown, and a reviewer leaderboard.

Everything lives on one page with a sidebar (Overview · Projects · Review Cycles ·
Findings) and add/edit modals.

## Run it

```bash
cd dashboard-pro
npm install
npm run dev        # http://localhost:3000
```

On first run it creates `data/app.db` and seeds sample projects, cycles, and
findings so the dashboard is populated immediately. Delete `data/app.db` to reset.

## Tech

- Next.js 14 (App Router) — UI + API routes
- SQLite via `better-sqlite3` — embedded, no server to run
- Schema: `lib/schema.js` · queries: `lib/queries.js` · connection/seed: `lib/db.js`, `lib/seed.js`

## API

| Method | Route | Purpose |
| --- | --- | --- |
| GET/POST | `/api/projects` | list / create projects |
| GET/PATCH/DELETE | `/api/projects/:id` | read / update / delete a project |
| GET/POST | `/api/cycles` | list (`?projectId=`) / create review cycles |
| GET/PATCH/DELETE | `/api/cycles/:id` | read / update / delete a cycle |
| GET/POST | `/api/findings` | list (`?resolved=&severity=`) / add a finding |
| PATCH | `/api/findings/:id` | resolve / reopen a finding |
| GET | `/api/metrics` | aggregate dashboard metrics |
| GET/PATCH | `/api/checkpoint?repo=` | read / set the last-reviewed commit per repo |
| POST | `/api/reviews` | **ingest a per-commit result from the code-reviewer skill** |

## Commit-based review workflow

The agent reviews a repo's **new commits since the last run**, not the whole project:

1. Agent reads the checkpoint: `GET /api/checkpoint?repo=owner/repo`.
2. First run (`lastReviewedSha` null) → review only the latest commit; later runs →
   review every commit after the checkpoint.
3. For each commit, it reviews the changed files (crash-safety + performance first)
   and posts one result to `/api/reviews` with `commit_sha` + `commit_message`.
4. Each post creates a review cycle and **advances the checkpoint** to that commit,
   so no commit is ever reviewed twice.

## Wire the code-reviewer agent to it

The `/api/reviews` endpoint accepts the JSON the `code-reviewer` skill emits. It
matches (or creates) a project by repo, creates a review cycle + findings, stores
the commit sha/message, and advances the repo checkpoint.

```bash
curl -X POST http://localhost:3000/api/reviews \
  -H "Content-Type: application/json" \
  -d @review.json
```

So after the agent reviews a PR, it can push the result straight into the console
and it shows up under the right project with a fresh review round.

## Verify the database layer

```bash
npm run test:db     # runs the schema + query checks against node:sqlite
```

## Scoring

Each dimension is 0–100. Overall is weighted with security counted double:

```
overall = round((reusability + standards + 2*security + correctness) / 5)
```
