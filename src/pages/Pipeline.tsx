import { Fragment, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useBridge, useToast } from "../lib/store";
import { CONTACT_STAGES, ROLE_STATUSES, type Company, type ContactStage, type Interaction, type RoleStatus } from "../data/types";
import { cbsCountLabel, displayTitle, fmtDate, liveRoles, peopleAt, relDays, tieFor, todayISO } from "../lib/compute";
import { fnShort } from "../data/helpers";
import { Avatar, CompanyLogo } from "../components/ui";
import { tieClass } from "../lib/compute";
import { Icon } from "../components/icons";

/*
 * My pipeline as a smart table: one row per saved company, the people you contacted nested under it.
 * A person's stage follows what you logged (sent, reply, chat) unless you set it yourself; whichever is
 * newer wins. The last column tracks the open roles you care about and how far you got with each.
 */

type Row = {
  c: Company;
  savedAt: string;
  order: number | null;
  people: PersonRow[];
  last: string | null; // latest activity at this company
  counts: Record<ContactStage, number>;
  nextDue: string | null;
};
type PersonRow = {
  personId: string;
  stage: ContactStage;
  auto: boolean; // true when the stage comes from the log, not a manual choice
  lastTouch: Interaction | null;
  dueOn: Interaction | null; // the message carrying the open follow-up date
  note: string;
};

const STAGE_CLASS: Record<ContactStage, string> = { "Reached out": "s1", "Has responded": "s2", "Chat scheduled": "s3" };
const STATUS_CLASS: Record<RoleStatus, string> = { Interested: "r0", Applied: "r1", Interviewing: "r2", Offer: "r3" };
type Filter = "all" | "due" | "responded" | "applied";

export default function Pipeline() {
  const { db, profile, mySaved, myInteractions, contacts, roleTracks, setContact, setRoleStatus, reorderSaved, toggleSave, logInteraction, updateInteraction } = useBridge();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<"mine" | "recent" | "name" | "responses">("mine");
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const today = todayISO();

  const openPerson = (id: string) => {
    const next = new URLSearchParams(params);
    next.set("person", id);
    setParams(next);
  };

  const rows: Row[] = useMemo(() => {
    const byCompany = new Map(db.companies.map((c) => [c.id, c]));
    return mySaved
      .filter((s) => byCompany.has(s.companyId)) // a company below the CMC's bar drops out quietly
      .map((s) => {
        const c = byCompany.get(s.companyId)!;
        const log = myInteractions.filter((i) => i.companyId === c.id).sort((a, b) => b.date.localeCompare(a.date));
        const ids = [...new Set([...log.map((i) => i.personId), ...contacts.filter((x) => x.companyId === c.id).map((x) => x.personId)])];
        const people: PersonRow[] = ids.map((pid) => {
          const mine = log.filter((i) => i.personId === pid);
          const derived: ContactStage = mine.some((i) => i.type === "Coffee chat") ? "Chat scheduled" : mine.some((i) => i.type === "Reply") ? "Has responded" : "Reached out";
          const ct = contacts.find((x) => x.personId === pid);
          const manual = !!ct?.stage && (!mine[0] || ct.updatedAt >= mine[0].date);
          const stage = manual ? ct!.stage! : derived;
          const dueOn = stage === "Reached out" ? (mine.find((i) => (i.type === "Message sent" || i.type === "Follow-up") && i.followUpDue) ?? null) : null;
          return { personId: pid, stage, auto: !manual, lastTouch: mine[0] ?? null, dueOn, note: ct?.note ?? "" };
        });
        const counts = { "Reached out": 0, "Has responded": 0, "Chat scheduled": 0 } as Record<ContactStage, number>;
        people.forEach((p) => counts[p.stage]++);
        const dues = people.map((p) => p.dueOn?.followUpDue).filter(Boolean).sort() as string[];
        return { c, savedAt: s.dateSaved, order: s.sortOrder ?? null, people, last: log[0]?.date ?? null, counts, nextDue: dues[0] ?? null };
      });
  }, [db.companies, mySaved, myInteractions, contacts]);

  const tracked = (companyId: string) => roleTracks.filter((r) => r.companyId === companyId);
  const appliedCount = roleTracks.filter((r) => r.status !== "Interested").length;

  const shown = rows
    .filter((r) => !q.trim() || r.c.name.toLowerCase().includes(q.trim().toLowerCase()) || r.people.some((p) => db.people.find((x) => x.id === p.personId)?.name.toLowerCase().includes(q.trim().toLowerCase())))
    .filter((r) =>
      filter === "due" ? !!r.nextDue && r.nextDue <= today : filter === "responded" ? r.counts["Has responded"] + r.counts["Chat scheduled"] > 0 : filter === "applied" ? tracked(r.c.id).some((t) => t.status !== "Interested") : true
    )
    .sort((a, b) =>
      sort === "mine"
        ? // Your order; companies you haven't placed yet sit on top, newest first.
          (a.order ?? -1) - (b.order ?? -1) || b.savedAt.localeCompare(a.savedAt)
        : sort === "name"
        ? a.c.name.localeCompare(b.c.name)
        : sort === "responses"
          ? b.counts["Has responded"] + b.counts["Chat scheduled"] - (a.counts["Has responded"] + a.counts["Chat scheduled"]) || a.c.name.localeCompare(b.c.name)
          : (b.last ?? b.savedAt).localeCompare(a.last ?? a.savedAt)
    );

  // Open the most active companies at first; the student can expand or collapse any row.
  useEffect(() => {
    setOpen((cur) => (cur.size ? cur : new Set(rows.filter((r) => r.people.length).slice(0, 4).map((r) => r.c.id))));
  }, [rows]);
  const toggle = (id: string) => setOpen((cur) => {
    const n = new Set(cur);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });

  // Reordering works on the full list in "My order" with no search or filter, so nothing hidden gets shuffled.
  const canReorder = sort === "mine" && !q.trim() && filter === "all";
  const move = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    // Dropping on a row takes that row's place; the rows in between shift by one.
    const ids = shown.map((r) => r.c.id);
    const to = ids.indexOf(toId);
    ids.splice(ids.indexOf(fromId), 1);
    ids.splice(to, 0, fromId);
    reorderSaved(ids);
  };
  const nudge = (id: string, dir: -1 | 1) => {
    const ids = shown.map((r) => r.c.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    reorderSaved(ids);
  };

  const reached = rows.reduce((n, r) => n + r.people.length, 0);
  const responded = rows.reduce((n, r) => n + r.counts["Has responded"] + r.counts["Chat scheduled"], 0);
  const chats = rows.reduce((n, r) => n + r.counts["Chat scheduled"], 0);
  // People (not companies) whose follow-up date is today or earlier, so the pill counts follow-ups.
  const overdue = rows.reduce((n, r) => n + r.people.filter((p) => p.dueOn?.followUpDue && p.dueOn.followUpDue <= today).length, 0);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>My pipeline</h1>
          <p>Every company you saved, the people you reached there, and the roles you're going after. Edit any cell; it saves as you go.</p>
        </div>
        <Link to="/companies" className="btn ghost">
          Find more companies
        </Link>
      </div>

      <div className="pstats">
        <div><b>{rows.length}</b> {rows.length === 1 ? "company" : "companies"}</div>
        <div><b>{reached}</b> {reached === 1 ? "person" : "people"} reached</div>
        <div><b>{responded}</b> responded</div>
        <div><b>{chats}</b> {chats === 1 ? "chat" : "chats"} scheduled</div>
        <div><b>{appliedCount}</b> {appliedCount === 1 ? "role" : "roles"} applied or further</div>
        {overdue > 0 && (
          <div className="pstat-due">
            <b>{overdue}</b> {overdue === 1 ? "follow-up" : "follow-ups"} due
          </div>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="empty">
          Your pipeline is empty. Save companies with ♥ on <Link to="/companies">Companies</Link> or the <Link to="/map">network map</Link>, then reach out from any person's card.
        </div>
      ) : (
        <>
          <div className="ptools">
            <input className="input" placeholder="Search companies or people" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the pipeline" />
            <div className="seg" role="group" aria-label="Show">
              {(
                [
                  ["all", "All"],
                  ["due", "Follow-up due"],
                  ["responded", "Responded"],
                  ["applied", "Applied"],
                ] as [Filter, string][]
              ).map(([id, label]) => (
                <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>
                  {label}
                </button>
              ))}
            </div>
            <label className="sortlbl">
              <span className="small muted">Sort</span>
              <select className="select" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
                <option value="mine">My order (drag to reorder)</option>
                <option value="recent">Recent activity</option>
                <option value="responses">Most responses</option>
                <option value="name">A to Z</option>
              </select>
            </label>
            {sort === "mine" && !canReorder && <span className="small muted">Clear search and filters to reorder</span>}
            <button className="linkbtn small" onClick={() => setOpen(open.size ? new Set() : new Set(shown.map((r) => r.c.id)))}>
              {open.size ? "Collapse all" : "Expand all"}
            </button>
          </div>

          <div className="ptable" role="table" aria-label="My pipeline">
            <div className="ph" role="row">
              <span role="columnheader">Company</span>
              <span role="columnheader">People</span>
              <span role="columnheader">Next follow-up</span>
              <span role="columnheader" title="Pick open roles at this company and mark how far you got: Interested, Applied, Interviewing, Offer">
                Roles you're pursuing
              </span>
              <span role="columnheader">Last activity</span>
              <span role="columnheader" aria-label="Actions" />
            </div>
            {shown.length === 0 && <div className="empty" style={{ margin: 12 }}>Nothing matches. Try another filter.</div>}
            {shown.map((r) => {
              const isOpen = open.has(r.c.id);
              const roles = liveRoles(r.c.id, db.roles);
              const mineFn = (fid: string | null) => !!fid && !!profile?.targetFunctions.includes(fid);
              const tr = tracked(r.c.id);
              const untracked = roles.filter((x) => !tr.some((t) => t.roleId === x.id)).sort((a, b) => Number(mineFn(b.functionId)) - Number(mineFn(a.functionId)));
              const cbsHere = peopleAt(r.c.id, db).length;
              return (
                <Fragment key={r.c.id}>
                  <div
                    className={`pr${isOpen ? " open" : ""}${dragId === r.c.id ? " dragging" : ""}${overId === r.c.id && dragId && dragId !== r.c.id ? " over" : ""}`}
                    role="row"
                    draggable={canReorder && dragId === r.c.id}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", r.c.id);
                    }}
                    onDragOver={(e) => {
                      if (!dragId) return;
                      e.preventDefault();
                      setOverId(r.c.id);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragId) move(dragId, r.c.id);
                      setDragId(null);
                      setOverId(null);
                    }}
                    onDragEnd={() => {
                      setDragId(null);
                      setOverId(null);
                    }}
                  >
                    <span role="cell" className="pc-co">
                      {canReorder && (
                        <button
                          className="pdrag"
                          aria-label={`Reorder ${r.c.name}: drag, or press the up and down arrow keys`}
                          title="Drag to reorder"
                          onMouseDown={() => setDragId(r.c.id)}
                          onMouseUp={() => !overId && setDragId(null)}
                          onKeyDown={(e) => {
                            if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                              e.preventDefault();
                              nudge(r.c.id, e.key === "ArrowUp" ? -1 : 1);
                            }
                          }}
                        >
                          ⋮⋮
                        </button>
                      )}
                      <button className="pexp" onClick={() => toggle(r.c.id)} aria-expanded={isOpen} aria-label={`${isOpen ? "Collapse" : "Expand"} ${r.c.name}`}>
                        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                          <path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </button>
                      <CompanyLogo name={r.c.name} size="sm" />
                      <span className="pc-meta">
                        <Link to={`/companies/${r.c.id}`} className="pname">
                          {r.c.name}
                        </Link>
                        <span className="small muted">
                          {[r.c.stage, cbsHere ? cbsCountLabel(r.c.id, db) : ""].filter(Boolean).join(" · ") || "Stage not reported"}
                        </span>
                      </span>
                    </span>
                    <span role="cell" className="pc-people">
                      {r.people.length ? (
                        <>
                          <span className="astack" aria-hidden="true">
                            {r.people.slice(0, 4).map((p) => {
                              const nm = db.people.find((x) => x.id === p.personId)?.name ?? "?";
                              return (
                                <span key={p.personId} className={`a ${STAGE_CLASS[p.stage]}`} title={`${nm}: ${p.stage}`}>
                                  {nm.split(" ").map((w) => w[0]).slice(0, 2).join("")}
                                </span>
                              );
                            })}
                            {r.people.length > 4 && <span className="a more">+{r.people.length - 4}</span>}
                          </span>
                          <span className="pc-counts">
                            {CONTACT_STAGES.filter((s) => r.counts[s]).map((s) => (
                              <span key={s} className={`stg ${STAGE_CLASS[s]}`}>
                                {r.counts[s]} {s === "Reached out" ? "reached out" : s === "Has responded" ? "responded" : "chat"}
                              </span>
                            ))}
                          </span>
                        </>
                      ) : (
                        <span className="small muted">
                          No outreach yet ·{" "}
                          <Link to={`/companies/${r.c.id}`}>{cbsHere ? "reach out" : "find people"}</Link>
                        </span>
                      )}
                    </span>
                    <span role="cell" className="pc-due">
                      {r.nextDue ? (
                        <span className={`duepill${r.nextDue <= today ? " late" : ""}`}>
                          {r.nextDue < today ? "Overdue · " : r.nextDue === today ? "Today · " : ""}
                          {fmtDate(r.nextDue, { month: "short", day: "numeric" })}
                        </span>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </span>
                    <span role="cell" className="pc-roles">
                      {tr.map((t) => (
                        <span key={t.roleId} className={`rchip ${STATUS_CLASS[t.status]}`} title={t.roleTitle}>
                          <span className="rt">{t.roleTitle}</span>
                          <select
                            value={t.status}
                            aria-label={`Status for ${t.roleTitle}`}
                            onChange={(e) => setRoleStatus(r.c.id, t.roleId, t.roleTitle, e.target.value === "remove" ? null : (e.target.value as RoleStatus))}
                          >
                            {ROLE_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                            <option value="remove">Stop tracking</option>
                          </select>
                        </span>
                      ))}
                      {untracked.length > 0 ? (
                        <select
                          className="radd"
                          value=""
                          aria-label={`Track a role at ${r.c.name}`}
                          onChange={(e) => {
                            const role = roles.find((x) => x.id === e.target.value);
                            if (role) setRoleStatus(r.c.id, role.id, role.titleAsPosted.trim(), "Interested");
                          }}
                        >
                          <option value="">+ Add a role</option>
                          {untracked.map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.titleAsPosted.trim()}
                              {mineFn(x.functionId) ? ` (${fnShort(x.functionId!)})` : ""}
                            </option>
                          ))}
                        </select>
                      ) : (
                        !tr.length && <span className="small muted">No open NYC roles posted</span>
                      )}
                    </span>
                    <span role="cell" className="pc-last small muted">
                      {r.last ? relDays(r.last) : `Saved ${relDays(r.savedAt)}`}
                    </span>
                    <span role="cell" className="pc-act">
                      <button
                        className="iconbtn"
                        title="Remove from pipeline"
                        aria-label={`Remove ${r.c.name} from your pipeline`}
                        onClick={() => {
                          toggleSave(r.c.id);
                          toast(`${r.c.name} removed from your pipeline. Your notes and logged outreach are kept.`);
                        }}
                      >
                        <span style={{ width: 16, height: 16, display: "inline-flex", color: "var(--strong)" }}>{Icon.heart(true)}</span>
                      </button>
                    </span>
                  </div>

                  {isOpen && (
                    <div className="psub" role="rowgroup">
                      {r.people.length === 0 ? (
                        <div className="pempty small muted">
                          Reach out from a CBS person's card on the <Link to={`/companies/${r.c.id}`}>{r.c.name} page</Link>; "Mark as sent" adds them here.
                        </div>
                      ) : (
                        <>
                          <div className="psh" role="row">
                            <span role="columnheader">Person</span>
                            <span role="columnheader">Stage</span>
                            <span role="columnheader">Last touch</span>
                            <span role="columnheader">Follow-up</span>
                            <span role="columnheader">Notes</span>
                            <span role="columnheader" aria-label="Log" />
                          </div>
                          {r.people.map((p) => (
                            <PersonLine
                              key={p.personId}
                              row={p}
                              companyId={r.c.id}
                              onOpen={() => openPerson(p.personId)}
                              onStage={(s) => setContact(p.personId, r.c.id, { stage: s })}
                              onNote={(note) => setContact(p.personId, r.c.id, { note })}
                              onDue={(d) => p.dueOn && updateInteraction(p.dueOn.id, { followUpDue: d || null })}
                              onLog={(type) => {
                                logInteraction({ personId: p.personId, companyId: r.c.id, type, via: "Logged manually" });
                                toast(`${type} logged`);
                              }}
                            />
                          ))}
                        </>
                      )}
                    </div>
                  )}
                </Fragment>
              );
            })}
          </div>
          <p className="small muted" style={{ marginTop: 10 }}>
            People's stages follow what you log ("Mark as sent", a reply, a chat) unless you change them here. "Roles you're pursuing" keeps track of the open roles you care about at each company, and how far you got: Interested, Applied, Interviewing, Offer. Applications are counted, without your name, for the CMC.
          </p>
        </>
      )}
    </>
  );
}

function PersonLine({
  row,
  companyId,
  onOpen,
  onStage,
  onNote,
  onDue,
  onLog,
}: {
  row: PersonRow;
  companyId: string;
  onOpen: () => void;
  onStage: (s: ContactStage | null) => void;
  onNote: (n: string) => void;
  onDue: (d: string) => void;
  onLog: (t: "Reply" | "Coffee chat") => void;
}) {
  const { db, profile } = useBridge();
  const person = db.people.find((x) => x.id === row.personId);
  const position = db.positions.find((x) => x.personId === row.personId && x.companyId === companyId) ?? db.positions.find((x) => x.personId === row.personId);
  const [note, setNote] = useState(row.note);
  useEffect(() => setNote(row.note), [row.note]);
  if (!person || !position) {
    return (
      <div className="psr" role="row">
        <span role="cell" className="small muted">
          Someone who has since left Bridge
        </span>
      </div>
    );
  }
  const tie = tieFor(person, position, profile, db.affiliations);
  return (
    <div className="psr" role="row">
      <span role="cell" className="ps-person">
        <Avatar name={person.name} tone={tieClass(tie)} />
        <span className="ps-text">
          <button className="linkbtn pname" onClick={onOpen} title="Open their card and draft a message">
            {person.name}
          </button>
          <span className="small muted ps-title">{displayTitle(person, position)}</span>
        </span>
      </span>
      <span role="cell">
        <select
          className={`stsel ${STAGE_CLASS[row.stage]}`}
          value={row.stage}
          aria-label={`Stage for ${person.name}`}
          title={row.auto ? "Set from what you logged" : "Set by you"}
          onChange={(e) => onStage(e.target.value as ContactStage)}
        >
          {CONTACT_STAGES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </span>
      <span role="cell" className="small ps-last">
        {row.lastTouch ? (
          <span>
            {({ "Message sent": "Sent", Reply: "Reply", "Coffee chat": "Chat", "Follow-up": "Follow-up" } as Record<string, string>)[row.lastTouch.type] ?? row.lastTouch.type}{" "}
            <span className="muted">· {relDays(row.lastTouch.date)}</span>
          </span>
        ) : (
          <span className="muted">—</span>
        )}
      </span>
      <span role="cell" className={row.dueOn ? "ps-due" : "ps-due ps-due-none"}>
        {row.dueOn ? (
          <input type="date" className="input pdate" value={row.dueOn.followUpDue ?? ""} onChange={(e) => onDue(e.target.value)} aria-label={`Follow-up date for ${person.name}`} />
        ) : (
          <span className="small muted">{row.stage === "Reached out" ? "None set" : "—"}</span>
        )}
      </span>
      <span role="cell">
        <textarea
          className="pnote"
          rows={1}
          placeholder="Add a note…"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => note !== row.note && onNote(note)}
          aria-label={`Notes on ${person.name}`}
        />
      </span>
      <span role="cell" className="ps-log">
        {row.stage === "Reached out" && (
          <button className="btn ghost sm" onClick={() => onLog("Reply")}>
            Log reply
          </button>
        )}
        {row.stage === "Has responded" && (
          <button className="btn ghost sm" onClick={() => onLog("Coffee chat")}>
            Log chat
          </button>
        )}
      </span>
    </div>
  );
}
