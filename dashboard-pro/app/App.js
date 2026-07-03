"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";

// 3D background loads client-side only (WebGL), so disable SSR.
const ThreeBackground = dynamic(() => import("./ThreeBackground"), { ssr: false });

const DIMS = ["reusability", "standards", "security", "correctness"];
const SEVS = ["critical", "high", "medium", "low", "info"];
const CYCLE_STATUS = ["open", "in_review", "changes_requested", "approved"];

function scoreColor(v) {
  if (v >= 85) return "var(--good)";
  if (v >= 70) return "var(--warn)";
  return "var(--bad)";
}
function scorePill(v) {
  return (
    <span className="score-pill" style={{ color: scoreColor(v || 0) }}>
      {v ?? "—"}
    </span>
  );
}
function fmtDate(s) {
  if (!s) return "—";
  const d = new Date(s.replace(" ", "T"));
  return isNaN(d) ? s : d.toLocaleDateString();
}
async function api(url, method = "GET", body) {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  return res.json();
}

export default function App({ initial }) {
  const [tab, setTab] = useState("overview");
  const [projects, setProjects] = useState(initial.projects);
  const [cycles, setCycles] = useState(initial.cycles);
  const [findings, setFindings] = useState(initial.findings);
  const [metrics, setMetrics] = useState(initial.metrics);
  const [modal, setModal] = useState(null); // {type, data}

  const refresh = useCallback(async () => {
    const [p, c, f, m] = await Promise.all([
      api("/api/projects"),
      api("/api/cycles"),
      api("/api/findings"),
      api("/api/metrics"),
    ]);
    setProjects(p.projects || []);
    setCycles(c.cycles || []);
    setFindings(f.findings || []);
    setMetrics(m || {});
  }, []);

  const nav = [
    { id: "overview", label: "Overview", icon: "◍" },
    { id: "projects", label: "Projects", icon: "▤", count: projects.length },
    { id: "cycles", label: "Review Cycles", icon: "⟳", count: cycles.length },
    { id: "findings", label: "Findings", icon: "◆", count: findings.filter((x) => !x.resolved).length },
    { id: "agentlog", label: "Agent Log", icon: "≣" },
  ];

  const openProjects = projects.filter((p) => p.status === "active");

  return (
    <div className="app">
      <ThreeBackground />

      <aside className="sidebar">
        <div className="brand">
          <span className="logo">✓</span>
          <span>Review Console<small>code quality tracker</small></span>
        </div>
        <nav className="nav">
          {nav.map((n) => (
            <button key={n.id} className={tab === n.id ? "active" : ""} onClick={() => setTab(n.id)}>
              <span className="ico">{n.icon}</span> {n.label}
              {n.count != null && <span className="count">{n.count}</span>}
            </button>
          ))}
        </nav>
      </aside>

      <div className="mobilebar">
        <div className="brand"><span className="logo">✓</span></div>
        <div className="mnav">
          {nav.map((n) => (
            <button key={n.id} className={tab === n.id ? "active" : ""} onClick={() => setTab(n.id)}>
              {n.label}
            </button>
          ))}
        </div>
      </div>

      <main className="main">
        {tab === "overview" && <Overview metrics={metrics} cycles={cycles} />}
        {tab === "projects" && (
          <Projects
            projects={projects}
            onAdd={() => setModal({ type: "project" })}
            onEdit={(p) => setModal({ type: "project", data: p })}
            onView={(p) => { setTab("cycles"); }}
            onDelete={async (p) => { if (confirm(`Delete "${p.name}" and all its review history?`)) { await api(`/api/projects/${p.id}`, "DELETE"); refresh(); } }}
          />
        )}
        {tab === "cycles" && (
          <Cycles
            cycles={cycles}
            projects={projects}
            onAdd={() => setModal({ type: "cycle" })}
            onEdit={(c) => setModal({ type: "cycle", data: c })}
            onDelete={async (c) => { if (confirm(`Delete review "${c.title}" (round ${c.round})?`)) { await api(`/api/cycles/${c.id}`, "DELETE"); refresh(); } }}
          />
        )}
        {tab === "findings" && (
          <Findings
            findings={findings}
            onToggle={async (f) => { await api(`/api/findings/${f.id}`, "PATCH", { resolved: !f.resolved }); refresh(); }}
          />
        )}
        {tab === "agentlog" && <AgentLog onNewResults={refresh} />}
      </main>

      {modal?.type === "project" && (
        <ProjectModal
          data={modal.data}
          onClose={() => setModal(null)}
          onSave={async (payload) => {
            if (modal.data) await api(`/api/projects/${modal.data.id}`, "PATCH", payload);
            else await api("/api/projects", "POST", payload);
            setModal(null);
            refresh();
          }}
        />
      )}
      {modal?.type === "cycle" && (
        <CycleModal
          data={modal.data}
          projects={openProjects.length ? openProjects : projects}
          onClose={() => setModal(null)}
          onSave={async (payload) => {
            if (modal.data) await api(`/api/cycles/${modal.data.id}`, "PATCH", payload);
            else await api("/api/cycles", "POST", payload);
            setModal(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}

/* ---------------- Agent Log (live) ---------------- */

function AgentLog({ onNewResults }) {
  const [lines, setLines] = useState([]);
  const [live, setLive] = useState(true);

  useEffect(() => {
    if (!live) return;
    let lastId = 0;
    let stopped = false;
    const tick = async () => {
      try {
        const j = await api(`/api/agent-log?after=${lastId}`);
        if (stopped) return;
        if (j.entries?.length) {
          lastId = j.lastId;
          setLines((cur) => [...cur, ...j.entries].slice(-500));
          onNewResults(); // new activity usually means new cycles/findings too
        } else if (lastId === 0 && j.lastId) {
          lastId = j.lastId;
        }
      } catch { /* dashboard offline blips — keep polling */ }
    };
    setLines([]);
    tick();
    const iv = setInterval(tick, 3000);
    return () => { stopped = true; clearInterval(iv); };
  }, [live, onNewResults]);

  return (
    <>
      <div className="topbar">
        <div><h1>Agent Log</h1><p>Live progress from the code-reviewer agent · polls every 3s</p></div>
        <div className="row-actions">
          <button className="btn ghost" onClick={() => setLive((v) => !v)}>{live ? "⏸ Pause" : "▶ Resume"}</button>
          <button className="btn danger" onClick={async () => { await api("/api/agent-log", "DELETE"); setLines([]); }}>Clear</button>
        </div>
      </div>
      <div className="card tight">
        <div className="loglines">
          {lines.map((l) => (
            <div className={`logline lv-${l.level}`} key={l.id}>
              <span className="mono muted small">{(l.created_at || "").slice(11, 19)}</span>
              {l.repo && <span className="badge">{l.repo}</span>}
              <span>{l.message}</span>
            </div>
          ))}
          {!lines.length && (
            <div className="empty">
              No agent activity yet. Run <span className="mono">claude -p &quot;start review&quot;</span> in a terminal — progress will stream here.
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/* ---------------- Overview ---------------- */

function Overview({ metrics, cycles }) {
  const t = metrics.totals || {};
  const dim = metrics.dimensions || {};
  const trend = metrics.trend || [];
  const sev = Object.fromEntries((metrics.severity || []).map((r) => [r.severity, r.n]));
  const verdicts = Object.fromEntries((metrics.verdicts || []).map((r) => [r.verdict, r.n]));
  const maxTrend = Math.max(100, ...trend.map((x) => x.overall || 0));
  const totalSev = SEVS.reduce((a, s) => a + (sev[s] || 0), 0);

  return (
    <>
      <div className="topbar">
        <div><h1>Overview</h1><p>Health across all projects and review cycles</p></div>
      </div>

      <div className="grid kpis">
        <Kpi label="Active projects" value={t.activeProjects ?? 0} />
        <Kpi label="Review cycles" value={t.totalCycles ?? 0} sub="all history" />
        <Kpi label="In progress" value={t.openCycles ?? 0} sub="open + in review" />
        <Kpi label="Avg health" value={t.avgOverall ?? 0} color={scoreColor(t.avgOverall ?? 0)} />
        <Kpi label="Open findings" value={t.openFindings ?? 0} />
        <Kpi label="Blocking" value={t.blockingFindings ?? 0} color={(t.blockingFindings ?? 0) ? "var(--bad)" : "var(--good)"} sub="critical + high" />
      </div>

      <div className="grid two" style={{ marginTop: 16 }}>
        <div className="card">
          <h3>Average score by dimension</h3>
          <div style={{ marginTop: 12 }}>
            {DIMS.map((d) => (
              <div className="bar-row" key={d}>
                <span className="label">{d}</span>
                <span className="bar-track"><span className="bar-fill" style={{ width: `${dim[d] || 0}%`, background: scoreColor(dim[d] || 0) }} /></span>
                <span className="val mono">{dim[d] ?? 0}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="card">
          <h3>Open findings by severity</h3>
          <div style={{ marginTop: 12 }}>
            {SEVS.map((s) => {
              const pct = totalSev ? Math.round(((sev[s] || 0) / totalSev) * 100) : 0;
              return (
                <div className="bar-row" key={s}>
                  <span className="label">{s}</span>
                  <span className="bar-track"><span className="bar-fill" style={{ width: `${pct}%`, background: sevColor(s) }} /></span>
                  <span className="val mono">{sev[s] || 0}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3>Overall score trend (last {trend.length} reviews)</h3>
        <div className="spark">
          {trend.map((x) => (
            <div className="col" key={x.id} title={`${x.title} — ${x.overall}`}>
              <div className="stick" style={{ height: `${(x.overall / maxTrend) * 74}px`, background: `linear-gradient(180deg, ${scoreColor(x.overall)}, #2b3a66)` }} />
              <span className="cap mono">{x.overall}</span>
            </div>
          ))}
          {!trend.length && <div className="empty">No reviews yet.</div>}
        </div>
      </div>

      <div className="grid two" style={{ marginTop: 16 }}>
        <div className="card">
          <h3>Verdicts</h3>
          <div className="chips" style={{ marginTop: 12 }}>
            <span className="badge v-approve">Approve · {verdicts.approve || 0}</span>
            <span className="badge v-comment">Comment · {verdicts.comment || 0}</span>
            <span className="badge v-request_changes">Changes · {verdicts.request_changes || 0}</span>
          </div>
        </div>
        <div className="card tight">
          <table>
            <thead><tr><th>Reviewer</th><th className="right">Reviews</th><th className="right">Avg score</th></tr></thead>
            <tbody>
              {(metrics.leaderboard || []).map((r) => (
                <tr key={r.reviewer}><td>{r.reviewer}</td><td className="right mono">{r.reviews}</td><td className="right">{scorePill(r.avgScore)}</td></tr>
              ))}
              {!(metrics.leaderboard || []).length && <tr><td colSpan={3}><div className="empty">No reviewers yet.</div></td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

function Kpi({ label, value, sub, color }) {
  return (
    <div className="card kpi lift">
      <h3>{label}</h3>
      <div className="big mono" style={color ? { color } : undefined}>{value}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}

/* ---------------- Projects ---------------- */

function Projects({ projects, onAdd, onEdit, onDelete }) {
  return (
    <>
      <div className="topbar">
        <div><h1>Projects</h1><p>{projects.length} tracked · add a project to start reviewing</p></div>
        <button className="btn primary" onClick={onAdd}>+ New project</button>
      </div>
      <div className="card tight">
        <table>
          <thead>
            <tr><th>Project</th><th>Team</th><th>Status</th><th className="right">Cycles</th><th className="right">Open findings</th><th className="right">Avg score</th><th>Last review</th><th></th></tr>
          </thead>
          <tbody>
            {projects.map((p) => (
              <tr key={p.id}>
                <td>
                  <div className="strong">{p.name}</div>
                  <div className="muted small">
                    {p.repo || "no repo"}
                    {p.branch && <span> · {p.branch}</span>}
                    {p.last_reviewed_sha && <span> · checkpoint @{p.last_reviewed_sha.slice(0, 7)}</span>}
                  </div>
                </td>
                <td>{p.team || "—"}</td>
                <td><span className={`badge st-${p.status}`}>{p.status}</span></td>
                <td className="right mono">{p.cycleCount}</td>
                <td className="right mono">{p.openFindings}</td>
                <td className="right">{scorePill(p.avgScore)}</td>
                <td className="muted mono">{fmtDate(p.lastReviewAt)}</td>
                <td>
                  <div className="row-actions">
                    <a className="btn sm ghost" href={`/api/report?project=${p.id}`} target="_blank" rel="noreferrer">Report</a>
                    <button className="btn sm ghost" onClick={() => onEdit(p)}>Edit</button>
                    <button className="btn sm danger" onClick={() => onDelete(p)}>Del</button>
                  </div>
                </td>
              </tr>
            ))}
            {!projects.length && <tr><td colSpan={8}><div className="empty">No projects yet. Click “New project”.</div></td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* ---------------- Cycles ---------------- */

function Cycles({ cycles, projects, onAdd, onEdit, onDelete }) {
  const [filter, setFilter] = useState("all");
  const [proj, setProj] = useState("all");
  const shown = cycles.filter(
    (c) => (filter === "all" || c.status === filter) && (proj === "all" || String(c.project_id) === proj)
  );
  return (
    <>
      <div className="topbar">
        <div><h1>Review Cycles</h1><p>Every review round is kept — full project history</p></div>
        <button className="btn primary" onClick={onAdd}>+ New review cycle</button>
      </div>
      <div className="chips">
        {["all", ...CYCLE_STATUS].map((s) => (
          <span key={s} className={`chip ${filter === s ? "active" : ""}`} onClick={() => setFilter(s)}>{s.replace("_", " ")}</span>
        ))}
        <select className="chip" value={proj} onChange={(e) => setProj(e.target.value)} style={{ marginLeft: "auto" }}>
          <option value="all">All projects</option>
          {projects.map((p) => <option key={p.id} value={String(p.id)}>{p.name}</option>)}
        </select>
      </div>
      <div className="card tight">
        <table>
          <thead>
            <tr><th>Change</th><th>Project</th><th>Round</th><th>Status</th><th className="right">Overall</th><th className="right">Sec</th><th>Reviewer</th><th className="right">Findings</th><th>Started</th><th></th></tr>
          </thead>
          <tbody>
            {shown.map((c) => (
              <tr key={c.id}>
                <td>
                  <div className="strong">{c.title}</div>
                  <div className="muted small">
                    {c.commit_sha ? <span className="mono">⎇ {c.commit_sha.slice(0, 7)}</span> : c.ref}
                  </div>
                </td>
                <td className="muted">{c.projectName}</td>
                <td className="mono">#{c.round}</td>
                <td><span className={`badge st-${c.status}`}>{c.status.replace("_", " ")}</span></td>
                <td className="right">{scorePill(c.overall)}</td>
                <td className="right">{scorePill(c.security)}</td>
                <td className="muted">{c.reviewer || "—"}</td>
                <td className="right mono">{c.openFindingCount}/{c.findingCount}</td>
                <td className="muted mono">{fmtDate(c.started_at)}</td>
                <td>
                  <div className="row-actions">
                    <a className="btn sm ghost" href={`/api/report?cycle=${c.id}`} target="_blank" rel="noreferrer">Report</a>
                    <button className="btn sm ghost" onClick={() => onEdit(c)}>Edit</button>
                    <button className="btn sm danger" onClick={() => onDelete(c)}>Del</button>
                  </div>
                </td>
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={10}><div className="empty">No review cycles match.</div></td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* ---------------- Findings ---------------- */

function Findings({ findings, onToggle }) {
  const [sev, setSev] = useState("all");
  const [show, setShow] = useState("open");
  const shown = findings.filter(
    (f) => (sev === "all" || f.severity === sev) && (show === "all" || (show === "open" ? !f.resolved : f.resolved))
  );
  const counts = Object.fromEntries(SEVS.map((s) => [s, findings.filter((f) => f.severity === s && !f.resolved).length]));
  return (
    <>
      <div className="topbar">
        <div><h1>Findings</h1><p>Issues logged across all reviews · resolve as you fix them</p></div>
      </div>
      <div className="chips">
        {["open", "resolved", "all"].map((s) => (
          <span key={s} className={`chip ${show === s ? "active" : ""}`} onClick={() => setShow(s)}>{s}</span>
        ))}
        <span style={{ width: 14 }} />
        {["all", ...SEVS].map((s) => (
          <span key={s} className={`chip ${sev === s ? "active" : ""}`} onClick={() => setSev(s)}>
            {s}{s !== "all" ? ` (${counts[s]})` : ""}
          </span>
        ))}
      </div>
      <div className="card tight">
        <table>
          <thead>
            <tr><th>Severity</th><th>Dimension</th><th>Issue</th><th>Location</th><th>Review</th><th className="right">Action</th></tr>
          </thead>
          <tbody>
            {shown.map((f) => (
              <tr key={f.id} className={f.resolved ? "resolved" : ""}>
                <td><span className={`badge sev-${f.severity}`}>{f.severity}</span></td>
                <td style={{ textTransform: "capitalize" }}>{f.dimension}</td>
                <td>
                  <div className={`strong ${f.resolved ? "strike" : ""}`}>{f.title}</div>
                  {f.suggestion && <div className="muted small">Fix: {f.suggestion}</div>}
                </td>
                <td className="muted mono small">{f.file}{f.line ? `:${f.line}` : ""}</td>
                <td className="muted small">{f.projectName} · {f.cycleRef}</td>
                <td className="right">
                  <button className="btn sm ghost" onClick={() => onToggle(f)}>{f.resolved ? "Reopen" : "Resolve"}</button>
                </td>
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={6}><div className="empty">No findings match.</div></td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* ---------------- Modals ---------------- */

function Modal({ title, onClose, children, foot }) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <header><h2>{title}</h2><button className="x" onClick={onClose}>×</button></header>
        <div className="body">{children}</div>
        <div className="foot">{foot}</div>
      </div>
    </div>
  );
}

function ProjectModal({ data, onClose, onSave }) {
  const [f, setF] = useState({
    name: data?.name || "",
    repo: data?.repo || "",
    branch: data?.branch || "",
    team: data?.team || "",
    description: data?.description || "",
    status: data?.status || "active",
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  // Branch dropdown: once a repo is entered, list its remote branches
  // (server runs `git ls-remote`) and pre-select the default branch.
  const [branchList, setBranchList] = useState(null); // null = no list, fall back to text input
  const [branchesLoading, setBranchesLoading] = useState(false);
  useEffect(() => {
    const repo = f.repo.trim();
    if (!repo || !/[\/@]/.test(repo)) { setBranchList(null); return; }
    let cancelled = false;
    const t = setTimeout(async () => {
      setBranchesLoading(true);
      try {
        const r = await fetch(`/api/branches?repo=${encodeURIComponent(repo)}`);
        const j = await r.json();
        if (cancelled) return;
        if (r.ok && j.branches?.length) {
          setBranchList(j.branches);
          setF((cur) =>
            cur.branch && j.branches.includes(cur.branch)
              ? cur
              : { ...cur, branch: j.defaultBranch || "" }
          );
        } else {
          setBranchList(null);
        }
      } catch {
        if (!cancelled) setBranchList(null);
      }
      if (!cancelled) setBranchesLoading(false);
    }, 600); // debounce while typing the repo
    return () => { cancelled = true; clearTimeout(t); };
  }, [f.repo]);
  return (
    <Modal
      title={data ? "Edit project" : "New project"}
      onClose={onClose}
      foot={<>
        <button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!f.name.trim()} onClick={() => onSave(f)}>{data ? "Save" : "Create"}</button>
      </>}
    >
      <div className="field"><label>Name *</label><input value={f.name} onChange={set("name")} placeholder="Booking API" /></div>
      <div className="field-row">
        <div className="field"><label>Repository</label><input value={f.repo} onChange={set("repo")} placeholder="owner/repo" /></div>
        <div className="field"><label>Branch{branchesLoading ? " (loading…)" : ""}</label>
          {branchList ? (
            <select value={f.branch} onChange={set("branch")}>
              <option value="">default branch</option>
              {branchList.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          ) : (
            <input value={f.branch} onChange={set("branch")} placeholder="default branch" />
          )}
        </div>
      </div>
      <div className="field"><label>Team</label><input value={f.team} onChange={set("team")} placeholder="Platform" /></div>
      <div className="field"><label>Description</label><textarea value={f.description} onChange={set("description")} /></div>
      <div className="field"><label>Status</label>
        <select value={f.status} onChange={set("status")}><option value="active">active</option><option value="archived">archived</option></select>
      </div>
    </Modal>
  );
}

function CycleModal({ data, projects, onClose, onSave }) {
  const [f, setF] = useState({
    project_id: data?.project_id || projects[0]?.id || "",
    title: data?.title || "",
    ref: data?.ref || "",
    author: data?.author || "",
    reviewer: data?.reviewer || "",
    round: data?.round || 1,
    status: data?.status || "in_review",
    verdict: data?.verdict || "comment",
    reusability: data?.reusability ?? 80,
    standards: data?.standards ?? 80,
    security: data?.security ?? 80,
    correctness: data?.correctness ?? 80,
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setNum = (k) => (e) => setF({ ...f, [k]: Number(e.target.value) });
  const overall = Math.round((Number(f.reusability) + Number(f.standards) + 2 * Number(f.security) + Number(f.correctness)) / 5);
  const payload = () => ({
    project_id: Number(f.project_id),
    title: f.title, ref: f.ref, author: f.author, reviewer: f.reviewer,
    round: Number(f.round), status: f.status, verdict: f.verdict,
    scores: { reusability: Number(f.reusability), standards: Number(f.standards), security: Number(f.security), correctness: Number(f.correctness) },
  });
  return (
    <Modal
      title={data ? "Edit review cycle" : "New review cycle"}
      onClose={onClose}
      foot={<>
        <span className="muted small" style={{ marginRight: "auto" }}>Overall score: <b style={{ color: scoreColor(overall) }}>{overall}</b></span>
        <button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!f.project_id || !f.title.trim()} onClick={() => onSave(payload())}>{data ? "Save" : "Create"}</button>
      </>}
    >
      <div className="field"><label>Project *</label>
        <select value={f.project_id} onChange={set("project_id")}>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      <div className="field"><label>Title *</label><input value={f.title} onChange={set("title")} placeholder="Add checkout endpoint" /></div>
      <div className="field-row">
        <div className="field"><label>Ref (PR / branch)</label><input value={f.ref} onChange={set("ref")} placeholder="PR #142" /></div>
        <div className="field"><label>Round</label><input type="number" min="1" value={f.round} onChange={setNum("round")} /></div>
      </div>
      <div className="field-row">
        <div className="field"><label>Author</label><input value={f.author} onChange={set("author")} /></div>
        <div className="field"><label>Reviewer</label><input value={f.reviewer} onChange={set("reviewer")} /></div>
      </div>
      <div className="field-row">
        <div className="field"><label>Status</label>
          <select value={f.status} onChange={set("status")}>{CYCLE_STATUS.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}</select>
        </div>
        <div className="field"><label>Verdict</label>
          <select value={f.verdict} onChange={set("verdict")}><option value="approve">approve</option><option value="comment">comment</option><option value="request_changes">request changes</option></select>
        </div>
      </div>
      <div className="field"><label>Scores</label>
        <div className="score-grid">
          {DIMS.map((d) => (
            <div className="field" key={d} style={{ margin: 0 }}>
              <label style={{ textTransform: "capitalize" }}>{d}<span className="range-val">{f[d]}</span></label>
              <input type="range" min="0" max="100" value={f[d]} onChange={setNum(d)} />
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}

function sevColor(s) {
  return { critical: "var(--bad)", high: "#fdba74", medium: "var(--warn)", low: "var(--info)", info: "var(--muted)" }[s];
}
