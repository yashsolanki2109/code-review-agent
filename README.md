# Code Review Agent + Live Dashboard

An automated code-review agent defined in a single Markdown skill, plus a Next.js
dashboard that tracks its results live. The agent reviews code for **reusability,
coding standards, security, and correctness**, and emits a structured JSON result
that the dashboard ingests and visualizes.

```
code-review-agent/
├─ skill/code-reviewer/
│  ├─ SKILL.md                      # the agent (one Markdown file)
│  └─ schema/review-result.schema.json
└─ dashboard/                       # Next.js live tracking app
   ├─ app/                          # UI + /api/reviews ingest route
   ├─ lib/store.js                  # JSON persistence
   └─ data/reviews.json             # results store (seeded with samples)
```

## 1. The agent (`skill/code-reviewer/SKILL.md`)

It's a Cowork/Claude Code **skill** — a single `.md` file with frontmatter and a
system prompt. Install it by copying the `code-reviewer` folder into your skills
directory:

- **Cowork / Claude Desktop:** `~/.claude/skills/code-reviewer/`
- **Claude Code (project):** `.claude/skills/code-reviewer/`

Then just ask in chat: *"review this PR"*, paste a diff, give a GitHub PR URL, or
point it at a local folder. It works with a connected GitHub repo (live PRs) or a
local folder. Each review produces a JSON block matching the schema.

## 2. Run the dashboard

```bash
cd dashboard
npm install
npm run dev
```

Open http://localhost:3000. It's seeded with sample reviews so you can see it
working immediately. The UI polls `/api/reviews` every 5 seconds, so new results
appear live.

What it shows: average health score, blocking (critical/high) issue count, per-
dimension scores, findings by severity, an overall-score trend, a recent-reviews
table, and a filterable findings list.

## 3. Wire the agent to the dashboard

After a review, send the JSON to the running dashboard so it shows up live:

```bash
curl -X POST http://localhost:3000/api/reviews \
  -H "Content-Type: application/json" \
  -d @review.json
```

Or append the review object to `dashboard/data/reviews.json` (it's a JSON array).
Re-posting an object with the same `id` updates that review in place.

### API

- `GET /api/reviews` → `{ reviews: [...], count }` (newest first)
- `POST /api/reviews` → ingest one review result (validates `scores` + `verdict`)

## Scoring

Each dimension is scored 0–100. Overall is a weighted average with security
counted double:

```
overall = round((reusability + standards + 2*security + correctness) / 5)
```

Verdict: `approve` (nits only), `comment` (medium issues), or `request_changes`
(any critical, or multiple high). Security criticals always force a change request.

## Optional: automate live GitHub reviews

Schedule the skill to review new open PRs on a cadence (e.g. every morning) and
POST results to the dashboard — so it fills up on its own. In Cowork, ask:
*"every morning, review new open PRs in <repo> with the code-reviewer skill and post
the results to my dashboard."*
