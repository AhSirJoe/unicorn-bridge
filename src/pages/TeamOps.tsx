import { useCallback, useEffect, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { api, useBridge, useToast } from "../lib/store";
import { cbsCountLabel, fmtDate, liveRoles, relDays } from "../lib/compute";
import type { Company } from "../data/types";
import AddCompany from "../components/AddCompanyDialog";
import { clubShort } from "../data/helpers";
import { Dialog } from "../components/ui";
import type { Flag } from "../data/types";
import DataUpload from "../components/DataUpload";

type Tab = "data" | "companies" | "speakers" | "flags" | "interest" | "metrics";

interface Run {
  id: string;
  kind: string;
  started_at: string;
  finished_at: string | null;
  status: string;
  summary: Record<string, unknown> | null;
}
interface Speaker {
  id: string;
  event_id: string;
  event_date: string;
  club: string;
  event_title: string;
  speaker_name: string;
  speaker_title: string;
  company_name: string;
  company_status: string;
  startup: string;
  company_id: string | null;
  decision: string;
  reason: string;
  source: string;
}
interface Removal {
  id: string;
  name: string;
  linkedin_url: string | null;
  contact_email: string | null;
  note: string | null;
  person_id: string | null;
  person_name: string | null;
  status: string;
  created: string;
}
interface Overview {
  flags: Flag[];
  removals: Removal[];
  runs: Run[];
  speakers: Speaker[];
  imports: { id: string; by_email: string; at: string; summary: Record<string, unknown> }[];
  funnel: Record<string, number>;
  freshness: Record<string, number | string>;
  hiddenCompanies: { id: string; name: string; stage: string | null; one_liner: string | null }[];
  speakerTies: SpeakerTie[];
}
interface SpeakerTie {
  person_id: string;
  name: string;
  current_title: string | null;
  company_id: string;
  company_name: string | null;
  card_kind: string;
  event_name: string | null;
  event_date: string | null;
  club: string | null;
}

/** Product team: the weekly work behind the MVP. Only emails on the team list can open it. */
export default function TeamOps() {
  const { isTeam } = useBridge();
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) ?? "data";
  const [o, setO] = useState<Overview | null>(null);
  const load = useCallback(() => api<Overview>("/api/team/overview").then(setO), []);
  useEffect(() => {
    if (isTeam) load();
  }, [isTeam, load]);
  if (!isTeam) return <Navigate to="/map" replace />;
  if (!o) return <div className="loading">Loading…</div>;
  const openFlags = o.flags.filter((f) => f.status === "Open").length + o.removals.filter((r) => r.status === "Open").length;
  const toReview = o.speakers.filter((s) => s.decision === "review" || s.decision === "add_company").length;

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">Bridge team only</div>
          <h1>Operations</h1>
          <p>The weekly work behind the MVP: refresh roles, review speaker ties, upload data, handle flags and removal requests, and read the metrics we're testing.</p>
        </div>
      </div>
      <div className="tabs" role="tablist">
        {(
          [
            ["data", "Data and refresh"],
            ["companies", `Companies${o.hiddenCompanies.length ? ` (${o.hiddenCompanies.length} taken down)` : ""}`],
            ["speakers", `Speaker ties${toReview ? ` (${toReview})` : ""}`],
            ["flags", `Flags and removals${openFlags ? ` (${openFlags})` : ""}`],
            ["interest", "Interest lists"],
            ["metrics", "MVP metrics"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setParams({ tab: id })}>
            {label}
          </button>
        ))}
      </div>
      {tab === "data" && <DataTab o={o} reload={load} />}
      {tab === "companies" && <CompaniesTab o={o} reload={load} />}
      {tab === "speakers" && <Speakers o={o} reload={load} />}
      {tab === "flags" && <Flags o={o} reload={load} />}
      {tab === "interest" && <Interest />}
      {tab === "metrics" && <Metrics o={o} />}
    </>
  );
}

function DataTab({ o, reload }: { o: Overview; reload: () => void }) {
  const { reload: reloadApp } = useBridge();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const f = o.freshness;

  const run = async (label: string, path: string) => {
    setBusy(label);
    try {
      const r = await api<Record<string, unknown>>(path, { method: "POST", json: {} });
      toast(`${label} done: ${Object.entries(r).filter(([, v]) => typeof v === "number").map(([k, v]) => `${v} ${k.replace(/([A-Z])/g, " $1").toLowerCase()}`).slice(0, 4).join(", ")}`);
      reload();
      reloadApp();
    } catch (e) {
      toast((e as Error).message);
    }
    setBusy(null);
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div className="tiles">
        <div className="tile">
          <div className="n">{f.open_roles}</div>
          <div className="l">live NYC business roles</div>
        </div>
        <div className={`tile${Number(f.unverified_roles) ? " alert" : ""}`}>
          <div className="n">{f.unverified_roles}</div>
          <div className="l">roles not re-verified in 14 days</div>
        </div>
        <div className="tile">
          <div className="n">
            {f.ai_titles} <span style={{ fontSize: 16, color: "var(--muted)" }}>of {f.titles}</span>
          </div>
          <div className="l">posted titles read by AI (the rest by rules)</div>
        </div>
        <div className="tile">
          <div className="n">{f.opted_out}</div>
          <div className="l">people hidden after a removal request</div>
        </div>
      </div>

      <div className="grid2">
        <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ fontSize: 18 }}>Live roles</h2>
          <p className="small muted">Pulls every company's public job board (Greenhouse, Ashby, Lever), keeps New York and remote-US business roles, and closes postings that disappeared. Runs automatically on the schedule set on the CMC page (monthly by default). Run it on demo morning too.</p>
          <button className="btn accent" style={{ alignSelf: "flex-start" }} disabled={!!busy} onClick={() => run("Roles refresh", "/api/team/refresh-roles")}>
            {busy === "Roles refresh" ? "Refreshing 91 job boards…" : "Refresh roles now"}
          </button>
          <RunList runs={o.runs.filter((r) => r.kind === "roles")} />
        </div>
        <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ fontSize: 18 }}>CBS speakers</h2>
          <p className="small muted">Reads CBS's public events calendar for speakers and panelists and queues them for review. Members-only club events aren't in the feed; add those by hand in the speaker CSV.</p>
          <button className="btn ghost" style={{ alignSelf: "flex-start" }} disabled={!!busy} onClick={() => run("Events import", "/api/team/import-events")}>
            {busy === "Events import" ? "Reading the calendar…" : "Import new CBS events"}
          </button>
          <p className="small muted">Oldest company data verified {f.oldest_company ? fmtDate(String(f.oldest_company)) : "–"}.</p>
          <div style={{ borderTop: "1px solid var(--line)", paddingTop: 10, display: "flex", flexDirection: "column", gap: 6 }}>
            <b className="small">Demo activity</b>
            <span className="small muted">Simulated students for the CMC view during the presentation. Never shown to students, never counted in the metrics here, cleared with one click.</span>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn ghost sm" disabled={!!busy} onClick={() => run("Demo activity", "/api/team/demo-activity")}>
                Load demo activity
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h2 style={{ fontSize: 18 }}>Update data</h2>
        <DataUpload onPublished={reload} />
        {o.imports.length > 0 && <p className="small muted">Last upload {relDays(o.imports[0].at)} by {o.imports[0].by_email}.</p>}
      </div>
    </div>
  );
}

function RunList({ runs }: { runs: Run[] }) {
  if (!runs.length) return <p className="small muted">No runs yet.</p>;
  return (
    <div className="history">
      {runs.slice(0, 4).map((r) => {
        const s = r.summary as { ok?: number; boards?: number; kept?: number; newRoles?: number; closed?: number; failed?: unknown[] } | null;
        return (
          <div key={r.id} className="h">
            <time>{relDays(r.started_at)}</time>
            <b>{r.status}</b>
            {s && (
              <span className="muted">
                {" "}
                · {s.ok}/{s.boards} boards, {s.kept} roles, {s.newRoles} new, {s.closed} closed{s.failed?.length ? `, ${s.failed.length} failed` : ""}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

const STATUS_LABEL: Record<string, string> = {
  venture_backed: "Venture-backed",
  pe_owned: "PE-owned",
  public: "Public",
  acquired: "Acquired",
  subsidiary: "Subsidiary",
  investor: "Investor",
  nonprofit: "Nonprofit",
  academic: "Academic",
  corporate_research: "Corporate research",
  pe_firm: "PE firm",
  unknown: "Unknown",
};

function Speakers({ o, reload }: { o: Overview; reload: () => void }) {
  const { reload: reloadApp } = useBridge();
  const toast = useToast();
  const [editing, setEditing] = useState<Speaker | null>(null);
  const [addingFor, setAddingFor] = useState<Speaker | null>(null);
  const put = async (id: string, json: Record<string, unknown>) => {
    try {
      await api(`/api/team/speakers/${id}`, { method: "PUT", json });
      reload();
      reloadApp();
      return true;
    } catch (x) {
      toast((x as Error).message);
      return false;
    }
  };
  const decide = (id: string, decision: string) => put(id, { decision });
  const groups: [string, Speaker[]][] = [
    ["To review", o.speakers.filter((s) => s.decision === "review")],
    ["Startup, company not in the directory yet", o.speakers.filter((s) => s.decision === "add_company")],
    ["Approved", o.speakers.filter((s) => s.decision === "approved")],
    ["Not a startup (PE-owned, public, acquired, investor…)", o.speakers.filter((s) => s.decision === "reject")],
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <p className="small muted">
        Speakers at CBS events become warm ties for students in that club. A tie only shows after someone here approves it. Location doesn't matter; ownership does: venture-backed startups count, PE-owned,
        public and acquired companies don't.
      </p>
      <SpeakerTies o={o} reload={reload} />
      {groups.map(([title, rows]) =>
        rows.length ? (
          <div key={title} className="panel">
            <h2 style={{ fontSize: 17, marginBottom: 8 }}>
              {title} ({rows.length})
            </h2>
            <div className="tablewrap">
              <table className="t">
                <thead>
                  <tr>
                    <th>Speaker</th>
                    <th>Company</th>
                    <th>Event</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <b>{s.speaker_name}</b>
                        <div className="small muted">{s.speaker_title}</div>
                      </td>
                      <td>
                        {s.company_id ? <Link to={`/companies/${s.company_id}`}>{s.company_name}</Link> : s.company_name}
                        <div className="small muted">{STATUS_LABEL[s.company_status] ?? s.company_status}</div>
                        {s.reason && <div className="small muted">{s.reason}</div>}
                      </td>
                      <td>
                        <span className="small">{s.event_title}</span>
                        <div className="small muted">
                          {clubShort(s.club)} · {s.event_date}
                          {/^\d+$/.test(s.event_id) && (
                            <>
                              {" · "}
                              <a href={`https://groups.gsb.columbia.edu/rsvp?id=${s.event_id}`} target="_blank" rel="noreferrer">
                                Event page
                              </a>
                            </>
                          )}
                        </div>
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        <button className="btn ghost sm" onClick={() => setEditing(s)}>
                          Edit
                        </button>{" "}
                        {s.decision === "add_company" && !s.company_id && (
                          <button className="btn sm" onClick={() => setAddingFor(s)} title="Add this company to Bridge, then approve the speaker">
                            Add company
                          </button>
                        )}
                        {s.decision === "approved" && (
                          <button className="btn ghost sm" onClick={() => window.confirm(`Take down ${s.speaker_name}? The tie disappears for students until approved again.`) && decide(s.id, "review")}>
                            Take down
                          </button>
                        )}{" "}
                        {s.decision !== "approved" && s.company_id && (
                          <button className="btn sm" onClick={() => decide(s.id, "approved")}>
                            Approve tie
                          </button>
                        )}
                        {s.decision !== "reject" && (
                          <button className="btn ghost sm" onClick={() => decide(s.id, "reject")}>
                            Not a startup
                          </button>
                        )}
                        {s.decision === "reject" && (
                          <button className="btn ghost sm" onClick={() => decide(s.id, "review")}>
                            Re-open
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null
      )}
      {editing && (
        <EditSpeaker
          title={`Edit ${editing.speaker_name}`}
          withCompany
          initial={{ name: editing.speaker_name, title: editing.speaker_title ?? "", eventName: editing.event_title ?? "", eventDate: editing.event_date ?? "", companyId: editing.company_id ?? "" }}
          onClose={() => setEditing(null)}
          onSave={async (f) => {
            const ok = await put(editing.id, { speakerName: f.name, speakerTitle: f.title, eventTitle: f.eventName, eventDate: f.eventDate, ...(f.companyId ? { companyId: f.companyId } : {}) });
            if (!ok) throw new Error("Not saved");
            toast(`${f.name} saved.`);
          }}
        />
      )}
      {addingFor && (
        <AddCompany
          initialName={addingFor.company_name}
          onClose={() => setAddingFor(null)}
          onSaved={async (id) => {
            if (await put(addingFor.id, { companyId: id, decision: "approved" })) toast(`${addingFor.company_name} added and ${addingFor.speaker_name} approved.`);
          }}
        />
      )}
    </div>
  );
}

function Flags({ o, reload }: { o: Overview; reload: () => void }) {
  const { db, reload: reloadApp } = useBridge();
  const toast = useToast();
  const target = (f: Flag) => {
    if (f.targetType === "Company") return db.companies.find((c) => c.id === f.targetId)?.name ?? f.targetId;
    if (f.targetType === "Role") return db.roles.find((r) => r.id === f.targetId)?.titleAsPosted ?? f.targetId;
    return db.people.find((p) => p.id === f.targetId)?.name ?? f.targetId;
  };
  const setFlag = async (id: string, status: string) => {
    await api(`/api/team/flags/${id}`, { method: "PUT", json: { status } });
    reload();
  };
  const resolve = async (id: string, action: "hide" | "reject") => {
    await api(`/api/team/removals/${id}`, { method: "PUT", json: { action } });
    toast(action === "hide" ? "Hidden everywhere." : "Request rejected; the person is visible again.");
    reload();
    reloadApp();
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="panel">
        <h2 style={{ fontSize: 17, marginBottom: 8 }}>Removal requests</h2>
        {o.removals.length ? (
          <table className="t">
            <tbody>
              {o.removals.map((r) => (
                <tr key={r.id}>
                  <td>
                    <b>{r.name}</b>
                    <div className="small muted">
                      {r.person_name ? `Matched: ${r.person_name} (hidden right away)` : "No automatic match: find and hide by hand"} · {relDays(r.created)}
                    </div>
                    {r.note && <div className="small">{r.note}</div>}
                  </td>
                  <td>{r.status}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {r.status === "Open" && (
                      <>
                        <button className="btn sm" onClick={() => resolve(r.id, "hide")} disabled={!r.person_id}>
                          Confirm hidden
                        </button>
                        <button className="btn ghost sm" onClick={() => resolve(r.id, "reject")}>
                          Reject
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="small muted">No removal requests.</p>
        )}
      </div>
      <div className="panel">
        <h2 style={{ fontSize: 17, marginBottom: 8 }}>Flags from students</h2>
        {o.flags.length ? (
          <table className="t">
            <tbody>
              {o.flags.map((f) => (
                <tr key={f.id}>
                  <td>
                    <b>{target(f)}</b>
                    <div className="small muted">
                      {f.targetType} · {f.field} · {relDays(f.created)}
                    </div>
                    {f.note && <div className="small">{f.note}</div>}
                  </td>
                  <td>{f.status}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {f.status === "Open" ? (
                      <>
                        <button className="btn sm" onClick={() => setFlag(f.id, "Fixed")}>
                          Fixed
                        </button>
                        <button className="btn ghost sm" onClick={() => setFlag(f.id, "Rejected")}>
                          Reject
                        </button>
                      </>
                    ) : (
                      <button className="btn ghost sm" onClick={() => setFlag(f.id, "Open")}>
                        Re-open
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="small muted">No flags yet.</p>
        )}
      </div>
    </div>
  );
}

function Interest() {
  const { db } = useBridge();
  const [q, setQ] = useState("");
  const list = db.companies.filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase())).slice(0, 40);
  return (
    <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <p className="small muted">Download a company's interest list as CSV, with links to each resume. Only students who gave consent are included. CBS shares the list as one package; it never screens or ranks it.</p>
      <input className="input" placeholder="Find a company" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 320 }} />
      <div className="chips">
        {list.map((c) => (
          <a key={c.id} className="chip" href={`/api/team/interest/${c.id}`}>
            {c.name} ↓
          </a>
        ))}
      </div>
    </div>
  );
}

function Metrics({ o }: { o: Overview }) {
  const f = o.funnel;
  const steps: [string, number][] = [
    ["Signed in with a CBS email", f.signed_in],
    ["Finished set-up", f.set_up],
    ["Saved at least one company", f.saved_one],
    ["Opened a draft", f.drafted],
    ["Marked a message sent", f.sent_any],
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="tiles">
        <div className="tile">
          <div className="n">{f.weekly_active}</div>
          <div className="l">weekly active seekers (North Star: logged outreach in 7 days)</div>
        </div>
        <div className="tile">
          <div className="n">{f.sent}</div>
          <div className="l">messages marked sent</div>
        </div>
        <div className="tile">
          <div className="n">{f.sent ? `${Math.round((f.replies / f.sent) * 100)}%` : "–"}</div>
          <div className="l">replies per message sent ({f.replies} replies)</div>
        </div>
        <div className="tile">
          <div className="n">{f.chats}</div>
          <div className="l">coffee chats logged</div>
        </div>
      </div>
      <div className="panel">
        <h2 style={{ fontSize: 17, marginBottom: 10 }}>Funnel</h2>
        <div className="bars">
          {steps.map(([label, n]) => (
            <div className="barrow" key={label}>
              <span>{label}</span>
              <span>
                <i style={{ width: `${f.signed_in ? Math.max(3, (n / f.signed_in) * 100) : 0}%` }} />
              </span>
              <span>{n}</span>
            </div>
          ))}
        </div>
        <p className="small muted" style={{ marginTop: 10 }}>
          {f.interest} interest-list sign-ups. Real students only: simulated demo students are never counted here.
        </p>
      </div>
    </div>
  );
}

/** Every company in Bridge: edit its basics, take it off the student pages, or put it back. Nothing is deleted. */
function CompaniesTab({ o, reload }: { o: Overview; reload: () => void }) {
  const { db, reload: reloadApp } = useBridge();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Company | null>(null);
  const [adding, setAdding] = useState(false);
  const ql = q.trim().toLowerCase();
  const rows = [
    ...db.companies.map((c) => ({ id: c.id, name: c.name, stage: c.stage, oneLiner: c.oneLiner, hidden: false, c })),
    ...o.hiddenCompanies.map((h) => ({ id: h.id, name: h.name, stage: h.stage, oneLiner: h.one_liner, hidden: true, c: null as Company | null })),
  ]
    .filter((r) => !ql || `${r.name} ${r.oneLiner ?? ""}`.toLowerCase().includes(ql))
    .sort((a, b) => Number(b.hidden) - Number(a.hidden) || a.name.localeCompare(b.name));
  const setHidden = async (id: string, name: string, hidden: boolean) => {
    if (hidden && !window.confirm(`Take ${name} off the student pages? Its data stays, and you can put it back here.`)) return;
    try {
      await api(`/api/team/companies/${id}`, { method: "PUT", json: { hidden } });
      toast(hidden ? `${name} is off the student pages.` : `${name} is back on the student pages.`);
      reload();
      reloadApp();
    } catch (x) {
      toast((x as Error).message);
    }
  };
  return (
    <div className="panel">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
        <div>
          <h2 style={{ fontSize: 17 }}>Companies ({db.companies.length} live{o.hiddenCompanies.length ? `, ${o.hiddenCompanies.length} taken down` : ""})</h2>
          <p className="small muted">Taking a company down hides it from Companies, the map, pipelines and the CMC view. Nothing is deleted.</p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <input className="input" placeholder="Search companies" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 200 }} aria-label="Search companies" />
          <button className="btn accent sm" onClick={() => setAdding(true)}>
            + Add a company
          </button>
        </div>
      </div>
      <div className="tablewrap">
        <table className="t">
          <thead>
            <tr>
              <th>Company</th>
              <th>Stage</th>
              <th>CBS people</th>
              <th className="num">Live roles</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  {r.hidden ? <b>{r.name}</b> : <Link to={`/companies/${r.id}`}>{r.name}</Link>}
                  <div className="small muted">{r.oneLiner}</div>
                </td>
                <td className="small">{r.stage ?? "–"}</td>
                <td className="small">{r.hidden ? "–" : cbsCountLabel(r.id, db)}</td>
                <td className="num">{r.hidden ? "–" : liveRoles(r.id, db.roles).length}</td>
                <td>{r.hidden ? <span className="pill grey">Taken down</span> : <span className="pill good">Live</span>}</td>
                <td style={{ whiteSpace: "nowrap" }}>
                  {r.c && (
                    <button className="btn ghost sm" onClick={() => setEditing(r.c)}>
                      Edit
                    </button>
                  )}{" "}
                  <button className="btn ghost sm" onClick={() => setHidden(r.id, r.name, !r.hidden)}>
                    {r.hidden ? "Put back" : "Take down"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && (
        <EditCompany
          c={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            reload();
            reloadApp();
          }}
        />
      )}
      {adding && (
        <AddCompany
          onClose={() => setAdding(false)}
          onSaved={() => {
            reload();
            reloadApp();
          }}
        />
      )}
    </div>
  );
}

function EditCompany({ c, onClose, onSaved }: { c: Company; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ name: c.name, oneLiner: c.oneLiner ?? "", sector: c.sector ?? "", hq: c.hq ?? "", stage: c.stage ?? "", careersUrl: c.careersUrl ?? "", linkedinUrl: c.linkedinUrl ?? "" });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api(`/api/team/companies/${c.id}`, { method: "PUT", json: f });
      toast(`${f.name} saved.`);
      onSaved();
      onClose();
    } catch (x) {
      toast((x as Error).message);
      setBusy(false);
    }
  };
  const field = (k: keyof typeof f, label: string, type = "text") => (
    <label className="field">
      <span>{label}</span>
      <input className="input" type={type} value={f[k]} onChange={set(k)} required={k === "name"} />
    </label>
  );
  return (
    <Dialog title={`Edit ${c.name}`} onClose={onClose}>
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {field("name", "Company name")}
        {field("oneLiner", "One-line description")}
        <div className="grid2" style={{ gap: 10 }}>
          {field("sector", "Sector")}
          {field("stage", "Latest round")}
        </div>
        {field("hq", "Headquarters")}
        {field("careersUrl", "Careers page", "url")}
        {field("linkedinUrl", "LinkedIn company page", "url")}
        <p className="small muted">Funding figures change through Update Bridge data, so every number keeps its source.</p>
        <div className="acts">
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn accent" disabled={busy || !f.name.trim()}>
            Save
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** Edit a speaker (queue entry or live tie): name, title, event, and for queue entries the company they belong to. */
function EditSpeaker({
  title,
  initial,
  withCompany,
  onClose,
  onSave,
}: {
  title: string;
  initial: { name: string; title: string; eventName: string; eventDate: string; companyId: string };
  withCompany: boolean;
  onClose: () => void;
  onSave: (f: { name: string; title: string; eventName: string; eventDate: string; companyId: string }) => Promise<void>;
}) {
  const { db } = useBridge();
  const toast = useToast();
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (f.eventDate && !/^\d{4}-\d{2}(-\d{2})?$/.test(f.eventDate)) return toast("Use a date like 2026-12-08.");
    setBusy(true);
    try {
      await onSave(f);
      onClose();
    } catch (x) {
      toast((x as Error).message);
      setBusy(false);
    }
  };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="grid2" style={{ gap: 10 }}>
          <label className="field">
            <span>Name</span>
            <input className="input" value={f.name} onChange={set("name")} required />
          </label>
          <label className="field">
            <span>Title</span>
            <input className="input" value={f.title} onChange={set("title")} />
          </label>
        </div>
        <label className="field">
          <span>Event</span>
          <input className="input" value={f.eventName} onChange={set("eventName")} />
        </label>
        <label className="field">
          <span>Event date</span>
          <input className="input" value={f.eventDate} onChange={set("eventDate")} placeholder="2026-12-08" />
        </label>
        {withCompany && (
          <label className="field">
            <span>Company in Bridge</span>
            <select className="select" value={f.companyId} onChange={set("companyId")}>
              <option value="">Not in Bridge yet</option>
              {[...db.companies]
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </label>
        )}
        <div className="acts">
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn accent" disabled={busy || !f.name.trim()}>
            Save
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** Live speaker ties, curated or approved from the queue: edit them, take them down, put them back. */
function SpeakerTies({ o, reload }: { o: Overview; reload: () => void }) {
  const { reload: reloadApp } = useBridge();
  const toast = useToast();
  const [editing, setEditing] = useState<SpeakerTie | null>(null);
  const put = async (t: SpeakerTie, json: Record<string, unknown>, msg: string) => {
    try {
      await api(`/api/team/speaker-ties/${t.person_id}`, { method: "PUT", json });
      toast(msg);
      reload();
      reloadApp();
    } catch (x) {
      toast((x as Error).message);
    }
  };
  if (!o.speakerTies.length) return null;
  return (
    <div className="panel">
      <h2 style={{ fontSize: 17, marginBottom: 4 }}>Speaker ties on Bridge ({o.speakerTies.filter((t) => t.card_kind === "speaker").length} live)</h2>
      <p className="small muted" style={{ marginBottom: 8 }}>
        What students see. Taking a tie down hides the person everywhere; putting it back restores it.
      </p>
      <div className="tablewrap">
        <table className="t">
          <thead>
            <tr>
              <th>Speaker</th>
              <th>Company</th>
              <th>Event</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {o.speakerTies.map((t) => {
              const live = t.card_kind === "speaker";
              return (
                <tr key={t.person_id}>
                  <td>
                    <b>{t.name}</b>
                    <div className="small muted">{t.current_title}</div>
                  </td>
                  <td>{t.company_name ? <Link to={`/companies/${t.company_id}`}>{t.company_name}</Link> : t.company_id}</td>
                  <td>
                    <span className="small">{t.event_name ?? "–"}</span>
                    <div className="small muted">{[t.club ? clubShort(t.club) : "", t.event_date].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td>{live ? <span className="pill good">Live</span> : <span className="pill grey">Taken down</span>}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <button className="btn ghost sm" onClick={() => setEditing(t)}>
                      Edit
                    </button>{" "}
                    <button
                      className="btn ghost sm"
                      onClick={() =>
                        (live ? window.confirm(`Take down ${t.name}'s speaker tie? Students won't see this person until you put it back.`) : true) &&
                        put(t, { hidden: live }, live ? `${t.name} is taken down.` : `${t.name} is live again.`)
                      }
                    >
                      {live ? "Take down" : "Put back"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {editing && (
        <EditSpeaker
          title={`Edit ${editing.name}`}
          withCompany={false}
          initial={{ name: editing.name, title: editing.current_title ?? "", eventName: editing.event_name ?? "", eventDate: editing.event_date ?? "", companyId: editing.company_id }}
          onClose={() => setEditing(null)}
          onSave={async (f) => {
            await api(`/api/team/speaker-ties/${editing.person_id}`, { method: "PUT", json: { name: f.name, title: f.title, eventName: f.eventName, eventDate: f.eventDate } });
            toast(`${f.name} saved.`);
            reload();
            reloadApp();
          }}
        />
      )}
    </div>
  );
}
