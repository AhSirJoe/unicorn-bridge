import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, useBridge, useToast } from "../lib/store";
import DataUpload from "../components/DataUpload";
import { CompanyLogo, Dialog } from "../components/ui";
import { Icon } from "../components/icons";
import { cbsLabel, displayTitle, fmtDate, isUpcoming, peopleAt, relDays } from "../lib/compute";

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
  cbs: number;
  speakers: number;
  applied: number;
}
interface CmcData {
  threshold: number;
  companies: number;
  companiesWithTies: number;
  busyContacts: number;
  studentsSetUp: number;
  noOutreach90: number;
  demoStudents: number;
  minRaisedMusd: number;
  totalCompanies: number;
  refreshEveryDays: number;
  lastRefresh: string | null;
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
  const [drafting, setDrafting] = useState<CmcRow | null>(null);
  const [adding, setAdding] = useState(false);
  const [allAsks, setAllAsks] = useState(false);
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
  // Where students are lining up: most interest-list sign-ups, then most saves (one fact each, no score).
  const asks = d.rows.filter((r) => r.interest >= 2).sort((a, b) => b.interest - a.interest || b.saves - a.saves || a.name.localeCompare(b.name));
  const shownAsks = allAsks ? asks : asks.slice(0, 6);
  const weekly = d.rows.filter((r) => r.messages7 > 0).sort((a, b) => b.messages7 - a.messages7);
  const maxWeek = Math.max(1, ...weekly.map((r) => r.messages7));
  const ninety = Date.now() - 90 * 864e5;
  const quiet = d.rows
    .filter((r) => !r.last_outreach || new Date(r.last_outreach).getTime() < ninety)
    .sort((a, b) => b.ties - a.ties || a.name.localeCompare(b.name));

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
          <div className="l">
            {d.busyContacts === 1 ? "contact" : "contacts"} sent {d.threshold}+ messages in the last 7 days
          </div>
        </div>
      </div>

      {asks.length > 0 && (
        <section className="panel asks" aria-labelledby="h-asks" style={{ marginBottom: 20 }}>
          <div className="asks-head">
            <div>
              <h2 id="h-asks" style={{ fontSize: 18 }}>
                Companies to approach
              </h2>
              <p className="small muted">Where students are lining up. Invite these startups to host a coffee chat or info session, or to post the roles students want.</p>
            </div>
            <span className="small muted">{asks.length} {asks.length === 1 ? "company" : "companies"} with 2+ sign-ups · most sign-ups first</span>
          </div>
          <div className="asks-grid">
            {shownAsks.map((r) => (
              <article key={r.id} className="ask">
                <header>
                  <CompanyLogo name={r.name} size="sm" />
                  <div style={{ minWidth: 0 }}>
                    <Link to={`/companies/${r.id}`} className="ask-co">
                      {r.name}
                    </Link>
                    <div className="small muted">{r.stage ?? "Stage not reported"}</div>
                  </div>
                  <Demand list={r.interest} roles={r.roles ?? 0} />
                </header>
                <dl className="ask-stats">
                  <div>
                    <dt>{r.interest}</dt>
                    <dd>on the interest list</dd>
                  </div>
                  <div>
                    <dt>{r.saves}</dt>
                    <dd>saved it</dd>
                  </div>
                  <div>
                    <dt>{r.roles ?? 0}</dt>
                    <dd>NYC roles</dd>
                  </div>
                  <div>
                    <dt>
                      {r.cbs}
                      {r.speakers ? <small title={`Plus ${r.speakers} CBS ${r.speakers === 1 ? "speaker" : "speakers"}`}> +{r.speakers}</small> : null}
                    </dt>
                    <dd>CBS people{r.speakers ? " (+ speakers)" : ""}</dd>
                  </div>
                </dl>
                <div className="ask-foot">
                  <span className="small">{(r.roles ?? 0) === 0 ? "No NYC roles posted: ask them to post one" : r.interest > (r.roles ?? 0) ? "More students than roles: invite them to campus" : "Strong interest: invite them to an info session"}</span>
                  <button className="btn accent sm" onClick={() => setDrafting(r)}>
                    {Icon.send()} Draft outreach
                  </button>
                </div>
              </article>
            ))}
          </div>
          {asks.length > shownAsks.length && (
            <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setAllAsks(true)}>
              Show all {asks.length}
            </button>
          )}
        </section>
      )}

      <div className="grid2" style={{ marginBottom: 20 }}>
        <div className="panel">
          <h2 style={{ fontSize: 18, marginBottom: 12 }}>Messages sent this week</h2>
          {weekly.length ? (
            <div className="bars">
              {weekly.slice(0, 12).map((r) => (
                <div className="barrow" key={r.id}>
                  <Link to={`/companies/${r.id}`}>{r.name}</Link>
                  <span>
                    <i style={{ width: `${Math.max(4, (r.messages7 / maxWeek) * 100)}%` }} />
                  </span>
                  <span>{r.messages7}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="small muted">No messages marked sent in the last 7 days.</p>
          )}
        </div>
        <div className="panel">
          <h2 style={{ fontSize: 18, marginBottom: 8 }}>
            No outreach in 90 days <span className="small muted">· {quiet.length}</span>
          </h2>
          {quiet.length ? (
            <ul className="quiet">
              {quiet.slice(0, 12).map((r) => (
                <li key={r.id}>
                  <Link to={`/companies/${r.id}`}>{r.name}</Link>{" "}
                  <span className="small muted">· {r.ties ? `${[r.cbs ? `${r.cbs} CBS ${r.cbs === 1 ? "person" : "people"}` : "", r.speakers ? `${r.speakers} ${r.speakers === 1 ? "speaker" : "speakers"}` : ""].filter(Boolean).join(" · ")}, none contacted` : "no CBS people on record"}</span>
                </li>
              ))}
              {quiet.length > 12 && <li className="small muted">and {quiet.length - 12} more (sort the table below)</li>}
            </ul>
          ) : (
            <p className="small muted">Every company has had outreach in the last 90 days.</p>
          )}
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
          <DataSettings d={d} isTeam={isTeam} onSaved={load} onAdd={() => setAdding(true)} />
          <p className="small muted">
            People data is the MVP seed, collected from public LinkedIn profiles; the CMC replaces it with the official alumni and club lists using the uploads below. {d.studentsSetUp}{" "}
            {d.studentsSetUp === 1 ? "student has" : "students have"} set up Bridge.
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
                <th className="num" title="Students who marked a role here Applied, Interviewing or Offer">Applied</th>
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
                  <td className="num">
                    {r.cbs}
                    {r.speakers ? <span className="small muted"> +{r.speakers} spk</span> : null}
                  </td>
                  <td className="num">{r.roles ?? "–"}</td>
                  <td className="num">{r.saves}</td>
                  <td className="num">{r.interest}</td>
                  <td>
                    <Demand list={r.interest} roles={r.roles ?? 0} />
                  </td>
                  <td className="num">{r.messages7}</td>
                  <td className="num">{r.replies30}</td>
                  <td className="num">{r.applied}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {editing && <EditCompany row={editing} onClose={() => setEditing(null)} onSaved={load} />}
      {drafting && <OutreachDraft row={drafting} onClose={() => setDrafting(null)} />}
      {adding && <AddCompany onClose={() => setAdding(false)} onSaved={load} />}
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

/** The CMC's data rules: which companies are in, how often roles refresh, and a way to add a company. */
function DataSettings({ d, isTeam, onSaved, onAdd }: { d: CmcData; isTeam: boolean; onSaved: () => void; onAdd: () => void }) {
  const toast = useToast();
  const { reload } = useBridge();
  const [bar, setBar] = useState(String(d.minRaisedMusd));
  const [every, setEvery] = useState(d.refreshEveryDays);
  const [running, setRunning] = useState(false);
  const save = async () => {
    await api("/api/team/settings", { method: "PUT", json: { minRaisedMusd: Number(bar) || 0, refreshEveryDays: every } });
    toast(`Saved. Bridge now includes startups that raised $${Number(bar) || 0}M or more, and refreshes roles every ${every === 1 ? "day" : `${every} days`}.`);
    onSaved();
    reload();
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div className="row" style={{ alignItems: "center", gap: 8 }}>
        <label className="small" htmlFor="bar" style={{ fontWeight: 600 }}>
          Include startups that raised at least $
        </label>
        <input id="bar" type="number" min={0} step={10} className="input" style={{ width: 90 }} value={bar} onChange={(e) => setBar(e.target.value)} disabled={!isTeam} />
        <span className="small" style={{ fontWeight: 600 }}>M</span>
        <span className="small muted">
          · {d.companies} of {d.totalCompanies} companies
        </span>
      </div>
      <div className="row" style={{ alignItems: "center", gap: 8 }}>
        <label className="small" htmlFor="every" style={{ fontWeight: 600 }}>
          Refresh roles from job boards
        </label>
        <select id="every" className="select" style={{ width: "auto" }} value={every} onChange={(e) => setEvery(Number(e.target.value))} disabled={!isTeam}>
          <option value={1}>Daily</option>
          <option value={7}>Weekly</option>
          <option value={14}>Every 2 weeks</option>
          <option value={30}>Monthly</option>
        </select>
        <span className="small muted">{d.lastRefresh ? `· last ${relDays(d.lastRefresh)}` : "· not run yet"}</span>
      </div>
      {isTeam && (
        <div className="row" style={{ gap: 8 }}>
          <button className="btn sm" onClick={save}>
            Save
          </button>
          <button
            className="btn ghost sm"
            disabled={running}
            onClick={async () => {
              setRunning(true);
              try {
                const r = await api<{ boards: number; ok: number; newRoles: number; closed: number }>("/api/team/refresh-roles", { method: "POST" });
                toast(`Checked ${r.ok} of ${r.boards} job boards: ${r.newRoles} new roles, ${r.closed} closed.`);
                onSaved();
                reload();
              } catch (e) {
                toast((e as Error).message);
              } finally {
                setRunning(false);
              }
            }}
          >
            {running ? "Refreshing…" : "Refresh roles now"}
          </button>
          <button className="btn ghost sm" onClick={onAdd}>
            + Add a company
          </button>
        </div>
      )}
    </div>
  );
}

/** Add one company by hand. Funding figures need a source; a Greenhouse, Ashby or Lever careers link turns on live roles. */
function AddCompany({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const { reload } = useBridge();
  const [f, setF] = useState({ name: "", oneLiner: "", sector: "", stage: "", totalRaised: "", lastRoundSize: "", lastRoundDate: "", sourceUrl: "", careersUrl: "", linkedinUrl: "" });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api<{ id: string; jobBoard: string | null }>("/api/team/companies", { method: "POST", json: f });
      toast(r.jobBoard ? `${f.name} added. Pulling its roles from ${r.jobBoard} now.` : `${f.name} added. No supported job board found, so roles won't refresh for it.`);
      onSaved();
      setTimeout(reload, 4000);
      onClose();
    } catch (x) {
      toast((x as Error).message);
      setBusy(false);
    }
  };
  return (
    <Dialog title="Add a company" onClose={onClose}>
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <label className="field">
          <span>Company name</span>
          <input className="input" value={f.name} onChange={set("name")} required />
        </label>
        <label className="field">
          <span>One-line description</span>
          <input className="input" value={f.oneLiner} onChange={set("oneLiner")} placeholder="AI platform for…" />
        </label>
        <div className="grid2" style={{ gap: 10 }}>
          <label className="field">
            <span>Sector</span>
            <input className="input" value={f.sector} onChange={set("sector")} placeholder="Fintech / AI" />
          </label>
          <label className="field">
            <span>Latest round</span>
            <input className="input" value={f.stage} onChange={set("stage")} placeholder="Series C" />
          </label>
          <label className="field">
            <span>Total raised ($M)</span>
            <input className="input" type="number" min={0} value={f.totalRaised} onChange={set("totalRaised")} />
          </label>
          <label className="field">
            <span>Latest round size ($M) and month</span>
            <span className="row" style={{ gap: 6 }}>
              <input className="input" type="number" min={0} value={f.lastRoundSize} onChange={set("lastRoundSize")} style={{ width: 90 }} />
              <input className="input" value={f.lastRoundDate} onChange={set("lastRoundDate")} placeholder="2026-11" style={{ width: 100 }} />
            </span>
          </label>
        </div>
        <label className="field">
          <span>Source for the funding figures</span>
          <input className="input" type="url" value={f.sourceUrl} onChange={set("sourceUrl")} placeholder="https://… (press release or article)" />
        </label>
        <label className="field">
          <span>Careers page</span>
          <input className="input" type="url" value={f.careersUrl} onChange={set("careersUrl")} placeholder="https://jobs.ashbyhq.com/…" />
        </label>
        <label className="field">
          <span>LinkedIn company page (optional)</span>
          <input className="input" type="url" value={f.linkedinUrl} onChange={set("linkedinUrl")} />
        </label>
        <p className="small muted">A Greenhouse, Ashby or Lever careers link turns on live roles. To add CBS people at this company, use Alumni and people in Update Bridge data.</p>
        <div className="acts">
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn accent" disabled={busy || !f.name.trim()}>
            Add company
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** An invitation the CMC sends from its own email. Aggregates only: never a student's name. Bridge sends nothing. */
function OutreachDraft({ row, onClose }: { row: CmcRow; onClose: () => void }) {
  const { db } = useBridge();
  const toast = useToast();
  const host = peopleAt(row.id, db, ["cbs", "speaker"])[0];
  const roles = row.roles ?? 0;
  const greeting = host ? `Hi ${host.person.name.split(" ")[0]},` : `Hi ${row.name} team,`;
  // "Alum" only once the class year has graduated (May); a current student is "part of the CBS community".
  const yr = Number(host?.person.cbsClassYear);
  const now = new Date();
  const graduated = !!yr && (yr < now.getFullYear() || (yr === now.getFullYear() && now.getMonth() >= 4));
  const hostLine = host
    ? host.position.kind === "cbs"
      ? graduated
        ? `As a ${cbsLabel(host.person)} alum, you'd be a natural host, and students would love to hear your path.`
        : "As part of the CBS community, you'd be a natural host, and students would love to hear your path."
      : "After your talk at CBS, students would love a closer look at the team."
    : "";
  // A company that has already come to campus gets thanked for past events only; an upcoming one is mentioned as upcoming.
  const mine = db.engagements.filter((e) => e.companyId === row.id).sort((a, b) => (b.eventDate ?? b.academicYear ?? "").localeCompare(a.eventDate ?? a.academicYear ?? ""));
  const past = mine.filter((e) => !isUpcoming(e.eventDate));
  const next = mine.filter((e) => isUpcoming(e.eventDate)).pop();
  const thanks = [
    past.length
      ? `Thank you again for ${past.length > 1 ? `the ${past.length} CBS events your team has hosted, most recently the ${past[0].type.toLowerCase()}` : `the ${past[0].type.toLowerCase()} your team hosted`}. Students are still asking about ${row.name}.`
      : "",
    next ? `We're looking forward to the ${next.type.toLowerCase()} on ${fmtDate(next.eventDate!, { month: "short", day: "numeric" })}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const subject = `CBS students and ${row.name}: ${past.length || next ? "another" : "a"} coffee chat or info session this spring?`;
  const initial = [
    greeting,
    "",
    `I'm on the Career Management Center team at Columbia Business School.${thanks ? ` ${thanks}` : ""} ${row.interest} CBS ${row.interest === 1 ? "student has" : "students have"} joined our interest list for ${row.name} so far, and ${row.saves} ${row.saves === 1 ? "has" : "have"} saved it to follow.${roles ? ` You have ${roles} business ${roles === 1 ? "role" : "roles"} open in New York,` : " We don't see business roles posted in New York yet,"} so we'd love to connect the two.`,
    "",
    `Would your team host a 45-minute coffee chat or info session in the next few weeks, on campus or virtual? We handle the room, promotion and RSVPs; you bring one or two people for a short talk and Q&A. ${hostLine}`.trim(),
    "",
    `We can also share a resume book from the students who opted in${roles ? "" : ", in case you're planning to hire for these roles soon"}.`,
    "",
    "Happy to work around your calendar.",
    "",
    "Best,",
    "[Your name]",
    "Career Management Center, Columbia Business School",
  ].join("\n");
  const [body, setBody] = useState(initial);
  const copy = async () => {
    await navigator.clipboard.writeText(`Subject: ${subject}\n\n${body}`);
    toast("Copied. Paste it into your email.");
  };
  return (
    <Dialog title={`Invite ${row.name}`} onClose={onClose}>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <p className="small muted">
          {host ? (
            <>
              Suggested contact: <b style={{ color: "var(--ink)" }}>{host.person.name}</b>, {displayTitle(host.person, host.position)}. Or send it to their recruiting team.
            </>
          ) : (
            "No CBS person on record here; send it to their recruiting or people team."
          )}
        </p>
        <label className="field">
          <span>Subject</span>
          <input className="input" value={subject} readOnly />
        </label>
        <label className="field">
          <span>Message</span>
          <textarea className="input" rows={14} value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
        <p className="small muted">Counts only, never student names. Bridge doesn't send anything: copy it into your own email.</p>
        <div className="acts">
          <button type="button" className="btn ghost" onClick={onClose}>
            Close
          </button>
          <button type="button" className="btn accent" onClick={copy}>
            {Icon.copy()} Copy email
          </button>
        </div>
      </div>
    </Dialog>
  );
}

function Demand({ list, roles }: { list: number; roles: number }) {
  if (!list) return <span className="small muted">No sign-ups yet</span>;
  if (!roles) return <span className="pill crit">{list} {list === 1 ? "student" : "students"}, no roles</span>;
  if (list > roles) return <span className="pill warm">{(list / roles).toFixed(1)} students per role</span>;
  return <span className="pill good">Roles cover demand</span>;
}
