import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, useBridge, useToast } from "../lib/store";
import DataUpload from "../components/DataUpload";
import { Dialog } from "../components/ui";

interface CmcRow {
  id: string;
  name: string;
  stage: string | null;
  roles: number | null;
  saves: number;
  interest: number;
  messages7: number;
  replies30: number;
  last_outreach: string | null;
  ties: number;
}
interface CmcData {
  threshold: number;
  companies: number;
  companiesWithTies: number;
  busyContacts: number;
  studentsSetUp: number;
  noOutreach90: number;
  demoStudents: number;
  rows: CmcRow[];
}

/** CMC view: read-only aggregates. No student names, and the CMC never filters or ranks students. */
export default function CmcTotals() {
  const { isTeam } = useBridge();
  const toast = useToast();
  const [d, setD] = useState<CmcData | null>(null);
  const [sort, setSort] = useState<"activity" | "ties" | "roles" | "name">("activity");
  const [threshold, setThreshold] = useState<number | null>(null);
  const [editing, setEditing] = useState<CmcRow | null>(null);
  const load = () =>
    api<CmcData>("/api/cmc").then((x) => {
      setD(x);
      setThreshold(x.threshold);
    });

  useEffect(() => {
    load();
  }, []);
  if (!d) return <div className="loading">Loading…</div>;

  const rows = [...d.rows].sort((a, b) =>
    sort === "ties" ? b.ties - a.ties : sort === "roles" ? (b.roles ?? 0) - (a.roles ?? 0) : sort === "name" ? a.name.localeCompare(b.name) : b.messages7 + b.saves + b.interest - (a.messages7 + a.saves + a.interest) || b.ties - a.ties
  );
  const messages = d.rows.reduce((n, r) => n + r.messages7, 0);
  const interest = d.rows.reduce((n, r) => n + r.interest, 0);
  const asks = d.rows.filter((r) => r.interest >= 2 && r.interest > (r.roles ?? 0));

  const saveThreshold = async () => {
    if (threshold === null) return;
    const r = await api<{ busyThreshold: number }>("/api/team/settings", { method: "PUT", json: { busyThreshold: threshold } });
    setThreshold(r.busyThreshold);
    toast(`Contacts are tagged "busy" after ${r.busyThreshold} CBS messages in 7 days.`);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">CMC view</div>
          <h1>Where CBS demand meets NYC startups</h1>
          <p>
            Which startups students are pursuing, where demand outruns posted roles, and which alumni are hearing from many students. Keep the companies, alumni and CBS events current from here.
            Student data stays aggregate: no names, and the CMC never filters or ranks students.
          </p>
        </div>
      </div>
      {d.demoStudents > 0 && (
        <div className="banner demo">
          <b>Includes simulated activity from {d.demoStudents} demo students</b> to show how this view looks in use. Student-facing pages never show it.
          {isTeam && (
            <button
              className="linkbtn small"
              onClick={async () => {
                await api("/api/team/demo-activity", { method: "POST", json: { action: "clear" } });
                load();
              }}
            >
              Clear demo activity
            </button>
          )}
        </div>
      )}
      {asks.length > 0 && (
        <div className="banner" style={{ background: "var(--warm-soft)", color: "var(--warm)" }}>
          <b>Where to ask a startup to post a role or host a coffee chat:</b> {asks.map((r) => `${r.name} (${r.interest} students, ${r.roles ?? 0} roles)`).join(", ")}.
        </div>
      )}
      <div className="tiles">
        <div className="tile">
          <div className="n">
            {d.companiesWithTies} <span style={{ fontSize: 18, color: "var(--muted)" }}>of {d.companies}</span>
          </div>
          <div className="l">companies with at least one CBS person or speaker</div>
        </div>
        <div className="tile">
          <div className="n">{messages}</div>
          <div className="l">messages students marked sent in the last 7 days</div>
        </div>
        <div className="tile">
          <div className="n">{interest}</div>
          <div className="l">interest-list sign-ups across companies</div>
        </div>
        <div className={`tile${d.busyContacts ? " alert" : ""}`}>
          <div className="n">{d.busyContacts}</div>
          <div className="l">contacts past the weekly limit (tagged "busy")</div>
        </div>
      </div>

      <div className="grid2" style={{ marginBottom: 20 }}>
        <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ fontSize: 18 }}>Protecting alumni time</h2>
          <p className="small muted">
            When a contact hears from this many CBS students in 7 days, students see a soft "Busy this week" tag and a nudge toward the interest list. It's a suggestion, never a block, so access stays
            equal.
          </p>
          <div className="row" style={{ alignItems: "center" }}>
            <label className="small" htmlFor="thr" style={{ fontWeight: 600 }}>
              Weekly messages before "busy"
            </label>
            <input id="thr" type="number" min={1} max={50} className="input" style={{ width: 90 }} value={threshold ?? ""} onChange={(e) => setThreshold(Number(e.target.value))} disabled={!isTeam} />
            {isTeam ? (
              <button className="btn sm" onClick={saveThreshold}>
                Save
              </button>
            ) : (
              <span className="small muted">Set by the CMC</span>
            )}
          </div>
        </div>
        <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ fontSize: 18 }}>Keeping the data current</h2>
          <p className="small muted">
            Roles refresh weekly from each company's own job board. People data is the MVP seed from public LinkedIn pages; the CMC replaces it with the official alumni and club lists using the
            uploads below.
          </p>
          <p className="small muted">
            {d.studentsSetUp} {d.studentsSetUp === 1 ? "student has" : "students have"} set up Bridge. {d.noOutreach90} companies have had no outreach in 90 days.
          </p>
        </div>
      </div>

      {isTeam && (
        <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 20 }} id="update">
          <h2 style={{ fontSize: 18 }}>Update Bridge data</h2>
          <p className="small muted">
            Download a table, edit it in Excel or Google Sheets (rename a company, add alumni from the official list, log an info session), and upload it back. Bridge checks every file and shows what
            will change before anything is published.
          </p>
          <DataUpload onPublished={load} />
        </div>
      )}

      <div className="panel">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
          <h2 style={{ fontSize: 18 }}>By company</h2>
          <label className="sortlbl">
            <span className="small muted">Sort</span>
            <select className="select" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
              <option value="activity">Most student activity</option>
              <option value="ties">Most CBS people</option>
              <option value="roles">Most NYC business roles</option>
              <option value="name">A to Z</option>
            </select>
          </label>
        </div>
        <div className="tablewrap">
          <table className="t">
            <thead>
              <tr>
                <th>Company</th>
                <th className="num">CBS people</th>
                <th className="num">NYC roles</th>
                <th className="num">Saved by</th>
                <th className="num">Interest list</th>
                <th>Demand vs supply</th>
                <th className="num">Messages (7 days)</th>
                <th className="num">Replies (30 days)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <Link to={`/companies/${r.id}`} style={{ color: "var(--ink)", fontWeight: 600 }}>
                      {r.name}
                    </Link>
                    <div className="small muted">
                      {r.stage ?? "Stage not reported"}
                      {isTeam && (
                        <>
                          {" · "}
                          <button className="linkbtn small" onClick={() => setEditing(r)}>
                            Edit
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                  <td className="num">{r.ties}</td>
                  <td className="num">{r.roles ?? "–"}</td>
                  <td className="num">{r.saves}</td>
                  <td className="num">{r.interest}</td>
                  <td>
                    <Demand list={r.interest} roles={r.roles ?? 0} />
                  </td>
                  <td className="num">{r.messages7}</td>
                  <td className="num">{r.replies30}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {editing && <EditCompany row={editing} onClose={() => setEditing(null)} onSaved={load} />}
    </>
  );
}

function EditCompany({ row, onClose, onSaved }: { row: CmcRow; onClose: () => void; onSaved: () => void }) {
  const { db, reload } = useBridge();
  const toast = useToast();
  const c = db.companies.find((x) => x.id === row.id);
  const [name, setName] = useState(c?.name ?? row.name);
  const [oneLiner, setOneLiner] = useState(c?.oneLiner ?? "");
  const [stage, setStage] = useState(c?.stage ?? "");
  const [careersUrl, setCareers] = useState(c?.careersUrl ?? "");
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    await api(`/api/team/companies/${row.id}`, { method: "PUT", json: { name, oneLiner, stage, careersUrl } });
    toast(`${name} updated`);
    reload();
    onSaved();
    onClose();
  };
  return (
    <Dialog title={`Edit ${row.name}`} onClose={onClose}>
      <form onSubmit={save} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <label className="field">
          <span>Company name</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label className="field">
          <span>One-line description</span>
          <input className="input" value={oneLiner} onChange={(e) => setOneLiner(e.target.value)} />
        </label>
        <label className="field">
          <span>Stage</span>
          <input className="input" value={stage} onChange={(e) => setStage(e.target.value)} placeholder="Series C" />
        </label>
        <label className="field">
          <span>Careers page</span>
          <input className="input" value={careersUrl} onChange={(e) => setCareers(e.target.value)} placeholder="https://" />
        </label>
        <p className="small muted">For funding figures, alumni and events, download the table above, edit it and upload it, so every change keeps its source.</p>
        <div className="acts">
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn accent">
            Save
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function Demand({ list, roles }: { list: number; roles: number }) {
  if (!list) return <span className="small muted">No sign-ups yet</span>;
  if (!roles) return <span className="pill crit">{list} students, no roles</span>;
  if (list > roles) return <span className="pill warm">{(list / roles).toFixed(1)} students per role</span>;
  return <span className="pill good">Roles cover demand</span>;
}
