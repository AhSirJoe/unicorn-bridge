import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { api, useBridge, useToast } from "../lib/store";
import { fmtDate, relDays } from "../lib/compute";
import type { Flag } from "../data/types";

type Tab = "data" | "speakers" | "flags" | "interest" | "metrics";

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
  if (!isTeam) return <Navigate to="/for-you" replace />;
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
  const [preview, setPreview] = useState<{ report: { ok: boolean; errors: string[]; warnings: string[]; counts: Record<string, number> }; changes: Record<string, { added: number; kept: number; removed: number }>; applied: boolean } | null>(null);
  const files = useRef<Record<string, File>>({});
  const [names, setNames] = useState<Record<string, string>>({});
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
  const upload = async (dryRun: boolean) => {
    const form = new FormData();
    for (const [k, file] of Object.entries(files.current)) form.set(k, file);
    setBusy(dryRun ? "Checking" : "Publishing");
    try {
      const r = await api<NonNullable<typeof preview>>(`/api/team/import${dryRun ? "?dryRun=1" : ""}`, { method: "POST", body: form });
      setPreview(r);
      if (r.applied) {
        toast("New data published.");
        reload();
        reloadApp();
      }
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
          <p className="small muted">Pulls every company's public job board (Greenhouse, Ashby, Lever), keeps New York and remote-US business roles, and closes postings that disappeared. Runs every Monday automatically. Run it on demo morning too.</p>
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
        </div>
      </div>

      <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h2 style={{ fontSize: 18 }}>Upload data (CMC or team)</h2>
        <p className="small muted">
          Replace the companies and people with new CSVs in the seed format (Company, Person, Position, and optionally Role and Affiliation). Bridge checks every file against the data rules first and shows
          what would change. Student activity, flags and removals are kept, and anyone who asked to be removed stays hidden.
        </p>
        <div className="uploads">
          {["Company", "Person", "Position", "Role", "Affiliation"].map((k) => (
            <label key={k} className="drop small">
              <b>{k}.csv</b>
              <span className="muted">{names[k] ?? (k === "Role" || k === "Affiliation" ? "optional" : "required")}</span>
              <input
                type="file"
                accept=".csv,text/csv"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  files.current[k] = file;
                  setNames((n) => ({ ...n, [k]: file.name }));
                  setPreview(null);
                }}
              />
            </label>
          ))}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn" disabled={!!busy || !names.Company || !names.Person || !names.Position} onClick={() => upload(true)}>
            {busy === "Checking" ? "Checking…" : "Check files"}
          </button>
          {preview?.report.ok && !preview.applied && (
            <button className="btn accent" disabled={!!busy} onClick={() => upload(false)}>
              {busy === "Publishing" ? "Publishing…" : "Publish these changes"}
            </button>
          )}
        </div>
        {preview && (
          <div className={`callout${preview.report.ok ? "" : " crit"}`}>
            {preview.report.ok ? (
              <>
                <b>{preview.applied ? "Published." : "Files pass every check."}</b>{" "}
                {Object.entries(preview.changes)
                  .map(([t, c]) => `${t}: ${c.added} new, ${c.kept} updated, ${c.removed} removed`)
                  .join(" · ")}
                . {preview.report.counts.shown_on_cards} people would show on cards.
              </>
            ) : (
              <>
                <b>Not published. Fix these first:</b>
                <ul>
                  {preview.report.errors.slice(0, 12).map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </>
            )}
            {preview.report.warnings.map((w) => (
              <div key={w} className="small muted">
                {w}
              </div>
            ))}
          </div>
        )}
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
  const decide = async (id: string, decision: string) => {
    await api(`/api/team/speakers/${id}`, { method: "PUT", json: { decision } });
    reload();
    if (decision === "approved") reloadApp();
  };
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
                          {s.club} · {s.event_date}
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
          {f.interest} interest-list sign-ups. Real counts from the database, across every student.
        </p>
      </div>
    </div>
  );
}
