import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, useBridge, useToast } from "../lib/store";
import DataUpload from "../components/DataUpload";
import { CompanyLogo, Dialog } from "../components/ui";
import { Icon } from "../components/icons";
import { cbsLabel, displayTitle, peopleAt } from "../lib/compute";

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
  const [drafting, setDrafting] = useState<CmcRow | null>(null);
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
          <div className="l">contacts past the weekly limit (tagged "busy")</div>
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
                    <dt>{r.ties}</dt>
                    <dd>CBS people</dd>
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
                  <span className="small muted">· {r.ties ? `${r.ties} CBS ${r.ties === 1 ? "person" : "people"}, none contacted` : "no CBS people on record"}</span>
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
          <p className="small muted">
            Roles refresh weekly from each company's own job board. People data is the MVP seed from public LinkedIn pages; the CMC replaces it with the official alumni and club lists using the
            uploads below.
          </p>
          <p className="small muted">
            {d.studentsSetUp} {d.studentsSetUp === 1 ? "student has" : "students have"} set up Bridge.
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
      {drafting && <OutreachDraft row={drafting} onClose={() => setDrafting(null)} />}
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

/** An invitation the CMC sends from its own email. Aggregates only: never a student's name. Bridge sends nothing. */
function OutreachDraft({ row, onClose }: { row: CmcRow; onClose: () => void }) {
  const { db } = useBridge();
  const toast = useToast();
  const host = peopleAt(row.id, db, ["cbs", "speaker"])[0];
  const roles = row.roles ?? 0;
  const greeting = host ? `Hi ${host.person.name.split(" ")[0]},` : `Hi ${row.name} team,`;
  const hostLine = host
    ? host.position.kind === "cbs"
      ? `As a ${cbsLabel(host.person)} alum, you'd be a natural host, and students would love to hear your path.`
      : "After your talk at CBS, students would love a closer look at the team."
    : "";
  // A company that has already come to campus gets thanked first and asked back.
  const past = db.engagements.filter((e) => e.companyId === row.id).sort((a, b) => (b.academicYear ?? "").localeCompare(a.academicYear ?? ""));
  const thanks = past.length
    ? `Thank you again for ${past.length > 1 ? `the ${past.length} CBS events your team has hosted, most recently the ${past[0].type.toLowerCase()}` : `the ${past[0].type.toLowerCase()}`}. Students are still asking about ${row.name}.`
    : "";
  const subject = `CBS students and ${row.name}: ${past.length ? "another" : "a"} coffee chat or info session this spring?`;
  const initial = [
    greeting,
    "",
    `I'm on the Career Management Center team at Columbia Business School.${thanks ? ` ${thanks}` : ""} ${row.interest} MBA students have joined our interest list for ${row.name} this term, and ${row.saves} are tracking it.${roles ? ` You have ${roles} business ${roles === 1 ? "role" : "roles"} open in New York,` : " We don't see business roles posted in New York yet,"} so we'd love to connect the two.`,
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
  if (!roles) return <span className="pill crit">{list} students, no roles</span>;
  if (list > roles) return <span className="pill warm">{(list / roles).toFixed(1)} students per role</span>;
  return <span className="pill good">Roles cover demand</span>;
}
