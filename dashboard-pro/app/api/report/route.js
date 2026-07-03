import { NextResponse } from "next/server";
import db from "@/lib/db";
import { getProject } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/report?project=<id>            — project report (recent cycles)
//     /api/report?repo=owner/repo&branch= — same, looked up by repo (+ branch)
//     &cycles=20                          — how many recent cycles to include
//     /api/report?cycle=<id>              — single-cycle report (one review/commit)
//
// Returns a self-contained HTML report (inline CSS, no JS) that can be saved
// to a file, printed, or sent to a developer as-is.

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const SEV_COLOR = { critical: "#dc2626", high: "#ea580c", medium: "#d97706", low: "#2563eb", info: "#64748b" };
const VERDICT = {
  approve: ["Approved", "#059669"],
  comment: ["Comment", "#d97706"],
  request_changes: ["Changes requested", "#dc2626"],
};
const scoreColor = (v) => (v >= 85 ? "#059669" : v >= 70 ? "#d97706" : "#dc2626");

export async function GET(request) {
  const q = request.nextUrl.searchParams;
  let project = null;
  let cycles;
  let singleCycle = null;

  if (q.get("cycle")) {
    singleCycle = db.prepare("SELECT * FROM review_cycles WHERE id = ?").get(Number(q.get("cycle")));
    if (!singleCycle) return NextResponse.json({ error: "cycle not found" }, { status: 404 });
    project = getProject(singleCycle.project_id);
    cycles = [singleCycle];
  } else {
    if (q.get("project")) {
      project = getProject(Number(q.get("project")));
    } else if (q.get("repo")) {
      project = db
        .prepare("SELECT * FROM projects WHERE repo = ? AND IFNULL(branch,'') = ?")
        .get(q.get("repo"), q.get("branch") || "");
    }
    if (!project) return NextResponse.json({ error: "project not found" }, { status: 404 });

    const limit = Math.min(Number(q.get("cycles")) || 20, 100);
    cycles = db
      .prepare("SELECT * FROM review_cycles WHERE project_id = ? ORDER BY started_at DESC LIMIT ?")
      .all(project.id, limit);
  }
  const findingsFor = db.prepare(
    `SELECT * FROM findings WHERE cycle_id = ?
     ORDER BY resolved, CASE severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END, id`
  );
  for (const c of cycles) c.findings = findingsFor.all(c.id);

  const all = cycles.flatMap((c) => c.findings);
  const open = all.filter((f) => !f.resolved);
  const blocking = open.filter((f) => f.severity === "critical" || f.severity === "high");
  const avg = cycles.length ? Math.round(cycles.reduce((a, c) => a + (c.overall || 0), 0) / cycles.length) : 0;
  const generated = new Date().toLocaleString();
  const reportTitle = singleCycle
    ? `Review Report — ${project.name} — ${singleCycle.title}`
    : `Code Review Report — ${project.name}`;

  const cycleHtml = cycles
    .map((c) => {
      const [vLabel, vColor] = VERDICT[c.verdict] || [c.verdict || "—", "#64748b"];
      const rows = c.findings
        .map(
          (f) => `
        <tr${f.resolved ? ' style="opacity:.55"' : ""}>
          <td><span class="pill" style="background:${SEV_COLOR[f.severity] || "#64748b"}">${esc(f.severity)}</span></td>
          <td>${esc(f.dimension)}</td>
          <td class="mono">${esc(f.file)}${f.line ? ":" + f.line : ""}</td>
          <td><strong>${esc(f.title)}</strong>${f.detail ? `<div class="muted">${esc(f.detail)}</div>` : ""}${
            f.suggestion ? `<div class="fix">Fix: ${esc(f.suggestion)}</div>` : ""
          }</td>
          <td>${f.resolved ? "resolved" : "open"}</td>
        </tr>`
        )
        .join("");
      return `
      <section class="cycle">
        <div class="cycle-head">
          <div>
            <h2>${esc(c.title)}</h2>
            <div class="muted mono">${c.commit_sha ? esc(c.commit_sha.slice(0, 10)) + " · " : ""}${esc(c.ref || "")} · ${esc(
        c.author || "unknown"
      )} · ${esc(c.started_at || "")}</div>
          </div>
          <div class="cycle-scores">
            <span class="pill" style="background:${vColor}">${vLabel}</span>
            <span class="score" style="color:${scoreColor(c.overall)}">${c.overall}</span>
          </div>
        </div>
        <div class="dims">
          ${["reusability", "standards", "security", "correctness"]
            .map((d) => `<span class="dim">${d}: <strong style="color:${scoreColor(c[d])}">${c[d]}</strong></span>`)
            .join("")}
        </div>
        ${
          c.findings.length
            ? `<table><thead><tr><th>Severity</th><th>Dimension</th><th>Location</th><th>Finding</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>`
            : `<p class="muted">No findings — clean review.</p>`
        }
      </section>`;
    })
    .join("");

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(reportTitle)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  * { box-sizing: border-box; }
  body { font: 14px/1.55 -apple-system, "Segoe UI", Roboto, sans-serif; color: #1e293b; margin: 0; background: #f1f5f9; }
  .wrap { max-width: 920px; margin: 0 auto; padding: 32px 20px 60px; }
  header { border-bottom: 3px solid #1e293b; padding-bottom: 16px; margin-bottom: 24px; }
  h1 { margin: 0 0 4px; font-size: 26px; }
  h2 { margin: 0; font-size: 17px; }
  .muted { color: #64748b; font-size: 12.5px; }
  .mono { font-family: ui-monospace, Consolas, monospace; }
  .kpis { display: flex; gap: 12px; flex-wrap: wrap; margin: 20px 0 28px; }
  .kpi { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 18px; min-width: 130px; }
  .kpi .n { font-size: 24px; font-weight: 700; }
  .kpi .l { font-size: 11.5px; text-transform: uppercase; letter-spacing: .05em; color: #64748b; }
  .cycle { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px 20px; margin-bottom: 18px; page-break-inside: avoid; }
  .cycle-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
  .cycle-scores { display: flex; align-items: center; gap: 10px; }
  .score { font-size: 26px; font-weight: 800; }
  .dims { display: flex; gap: 16px; flex-wrap: wrap; margin: 10px 0 14px; font-size: 12.5px; color: #475569; }
  .pill { color: #fff; border-radius: 99px; padding: 2px 10px; font-size: 11.5px; font-weight: 600; white-space: nowrap; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: .05em; color: #64748b; border-bottom: 2px solid #e2e8f0; padding: 6px 8px; }
  td { border-bottom: 1px solid #eef2f7; padding: 8px; vertical-align: top; }
  .fix { color: #059669; font-size: 12.5px; margin-top: 3px; }
  footer { margin-top: 28px; color: #94a3b8; font-size: 12px; text-align: center; }
  @media print { body { background: #fff; } .cycle { border: 1px solid #cbd5e1; } }
</style></head>
<body><div class="wrap">
  <header>
    <h1>${esc(reportTitle)}</h1>
    <div class="muted">${esc(project.repo || "no repo")}${project.branch ? " · branch " + esc(project.branch) : ""}${
    project.team ? " · " + esc(project.team) : ""
  } · generated ${esc(generated)}</div>
  </header>
  <div class="kpis">
    <div class="kpi"><div class="n" style="color:${scoreColor(avg)}">${avg}</div><div class="l">Avg health</div></div>
    <div class="kpi"><div class="n">${cycles.length}</div><div class="l">${singleCycle ? "Single review" : "Reviews included"}</div></div>
    <div class="kpi"><div class="n">${open.length}</div><div class="l">Open findings</div></div>
    <div class="kpi"><div class="n" style="color:${blocking.length ? "#dc2626" : "#059669"}">${blocking.length}</div><div class="l">Blocking (crit+high)</div></div>
  </div>
  ${cycles.length ? cycleHtml : '<p class="muted">No review cycles yet for this project.</p>'}
  <footer>Generated by the code-reviewer agent · Review Console</footer>
</div></body></html>`;

  return new NextResponse(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
