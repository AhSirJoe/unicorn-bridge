import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { useBridge, useToast } from "../lib/store";
import { fnName, fnShort } from "../data/helpers";
import type { CompanyEngagement, Role } from "../data/types";
import { UNVERIFIED_AFTER_DAYS, billions, cbsCountLabel, companyPattern, displayTitle, fmtDate, functionsHired, monthsSinceRound, money, newRoles30d, peersAt, peopleAt, peopleCards, roleStatus, roundDateLabel, stepUp, TIE_RULE, tieCountsByType, valuationChange, verifiedLabel, isUpcoming } from "../lib/compute";
import { Avatar, CompanyLogo, ExtLink, Source, VisaLabel } from "../components/ui";
import { Icon } from "../components/icons";
import PersonCard from "../components/PersonCard";
import FlagDialog from "../components/FlagDialog";
import InterestDialog from "../components/InterestDialog";

/** Words that, if missing from a posted title, mean the reading into a function is doing real work. */
const FN_WORDS: Record<string, RegExp> = {
  product: /product/i,
  "strategy-ops": /strateg|operat|bizops|biz ops|program/i,
  deployment: /deploy|engagement|implementation|customer success|solutions|client/i,
  gtm: /go-to-market|gtm|sales|revenue|account executive/i,
  partnerships: /partner|business development|bd|alliance|channel/i,
  "growth-marketing": /growth|marketing|brand/i,
  finance: /finance|fp&a|corporate development/i,
  cos: /chief of staff|generalist/i,
};

/** Screen 2A: the company page. */
export default function CompanyPage() {
  const { id } = useParams();
  const { db, profile, savedFor, toggleSave, roleTracks, myInterest, myInteractions, recordEvent } = useBridge();
  // Top-of-funnel interest for the CMC: one "viewed" per company per browser session, counted as distinct students.
  useEffect(() => {
    if (!id || !db.companies.some((x) => x.id === id)) return;
    const key = `viewed:${id}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* private mode: count it anyway */
    }
    recordEvent("company_viewed", null, id);
  }, [id, db.companies, recordEvent]);
  const toast = useToast();
  const [, setParams] = useSearchParams();
  const [flag, setFlag] = useState<null | { type: "Company" | "Role"; id: string }>(null);
  const [joining, setJoining] = useState(false);
  // Role filters: function (defaults to the student's targets the company is hiring for) and job type. null = default.
  const [fnFilter, setFnFilter] = useState<string[] | null>(null);
  const [typeFilter, setTypeFilter] = useState<string[]>([]);
  const [showAll, setShowAll] = useState(false);

  const c = db.companies.find((x) => x.id === id);
  const cards = useMemo(() => (c ? peopleCards(c.id, profile, db) : []), [c, profile, db]);
  if (!c) return <Navigate to="/companies" replace />;

  const saved = savedFor(c.id);
  const joined = myInterest(c.id);
  const dataPeers = peopleAt(c.id, db, ["peer"]);
  const studentPeers = peersAt(c, db.peers);
  const counts = tieCountsByType(cards, dataPeers.length + studentPeers.length);
  const targets = profile?.targetFunctions ?? [];
  const needsVisa = profile?.needsVisa;
  const allRoles = db.roles.filter((r) => r.companyId === c.id);
  const mineRoles = allRoles.filter((r) => r.functionId && targets.includes(r.functionId));
  // Functions CBS people here work in: roles in those functions come first, with a note (a fact, not a score).
  const cbsByFn = new Map<string, string[]>();
  for (const { person } of peopleAt(c.id, db, ["cbs"])) if (person.functionId) cbsByFn.set(person.functionId, [...(cbsByFn.get(person.functionId) ?? []), person.name.split(" ")[0]]);
  const hiredHere = [...new Set(allRoles.map((r) => r.functionId).filter(Boolean))] as string[];
  const activeFns = fnFilter ?? (mineRoles.length ? hiredHere.filter((f) => targets.includes(f)) : []);
  const typesHere = [...new Set(allRoles.map((r) => r.jobType))];
  const listed = allRoles
    .filter((r) => !activeFns.length || (r.functionId && activeFns.includes(r.functionId)))
    .filter((r) => !typeFilter.length || typeFilter.includes(r.jobType))
    .sort(
      (a, b) =>
        Number(needsVisa && a.visaStated === "No") - Number(needsVisa && b.visaStated === "No") ||
        Number(cbsByFn.has(b.functionId ?? "")) - Number(cbsByFn.has(a.functionId ?? "")) ||
        (b.postedDate ?? "").localeCompare(a.postedDate ?? "")
    );
  const shownRoles = showAll ? listed : listed.slice(0, 8);
  const hired = functionsHired(c.id, db.roles);
  const months = monthsSinceRound(c);
  const step = stepUp(c);
  // A sourced "None: …" label means there was no earlier priced round to compare with.
  const firstRound = !step && /^none\b/i.test(c.priorRoundLabel ?? "");
  const val = valuationChange(c);
  const newRoles = newRoles30d(c.id, db.roles);
  const pattern = companyPattern(c.id, db);
  const history = db.engagements.filter((e) => e.companyId === c.id);
  const shownCbs = peopleAt(c.id, db, ["cbs"]).length;
  const mine = myInteractions.filter((i) => i.companyId === c.id).sort((a, b) => b.date.localeCompare(a.date));
  const openPeer = (pid: string) => setParams((p) => {
    const n = new URLSearchParams(p);
    n.set("person", pid);
    return n;
  });

  return (
    <>
      <div className="crumbs">
        <Link to="/companies">Companies</Link> / {c.name}
      </div>

      <header className="cohead">
        <CompanyLogo name={c.name} />
        <div style={{ minWidth: 0 }}>
          <h1>{c.name}</h1>
          <p className="one">{c.oneLiner}</p>
          <div className="cotags">
            <span className="ctag">
              {Icon.building()} {c.sector}
            </span>
            <span className="ctag">{c.hq}</span>
            {c.stage && <span className="ctag">{c.stage}</span>}
            {c.headcountBand && (
              <span className="ctag" title={`Team size as a LinkedIn-style band${c.headcountAsOf ? `, as of ${roundDateLabel(c.headcountAsOf)}` : ""}. Trackers differ; the band is the safest read.`}>
                {Icon.people()} {c.headcountBand} employees
                {c.headcountSourceUrl && (
                  <ExtLink href={c.headcountSourceUrl} className="ctag-src">
                    source
                  </ExtLink>
                )}
              </span>
            )}
            <span className="ctag cbs">
              {cbsCountLabel(c.id, db)}
            </span>
            {c.linkedinUrl && (
              <ExtLink href={c.linkedinUrl} className="ctag li" onClick={() => recordEvent("linkedin_opened", null, c.id)}>
                {Icon.linkedin()} LinkedIn
              </ExtLink>
            )}
          </div>
        </div>
        <div className="acts">
          <button
            className={`btn ${saved ? "ghost" : ""}`}
            onClick={() => {
              toggleSave(c.id);
              toast(saved ? `${c.name} removed from your pipeline` : `${c.name} saved to your pipeline`);
            }}
            aria-pressed={!!saved}
          >
            <span style={{ width: 18, height: 18, display: "inline-flex", color: saved ? "var(--strong)" : undefined }}>{Icon.heart(!!saved)}</span>
            {saved ? "Saved" : "Save to pipeline"}
          </button>
          <button className="btn ghost" onClick={() => setFlag({ type: "Company", id: c.id })}>
            {Icon.flag()} Flag something wrong
          </button>
          {joined ? (
            <Link to={`/companies/${c.id}/interest`} className="btn ghost mobile-only">
              {Icon.check()} On the interest list
            </Link>
          ) : (
            <button className="btn accent mobile-only" onClick={() => setJoining(true)}>
              I'm interested: add me to the CBS interest list
            </button>
          )}
        </div>
      </header>

      <div className="colayout">
        <div>
          {history.length > 0 && <CbsHistory items={history} name={c.name} openPerson={openPeer} />}

          {/* Overview and funding: reported figures, each with a source and date */}
          <section aria-labelledby="h-overview">
            <h2 id="h-overview" className="sec-title">
              Overview
            </h2>
            <div className="stats">
              <div>
                <div className="k">Last round</div>
                <div className="v">{c.lastRoundSize ? money(c.lastRoundSize) : "Not reported"}</div>
                <div className="s">{[c.stage, roundDateLabel(c.lastRoundDate)].filter(Boolean).join(", ") || "Round not reported"}</div>
              </div>
              <div>
                <div className="k">{c.valuationEstimate ? "Valuation (estimate)" : "Valuation (reported)"}</div>
                <div className="v">{c.valuationB ? `${c.valuationEstimate ? "~" : ""}${billions(c.valuationB)}` : "Undisclosed"}</div>
                <div className="s">
                  {c.valuationEstimate
                    ? "Press estimate; the company hasn't disclosed it"
                    : val
                      ? `Up from ${billions(val.from)}${val.since ? ` in ${roundDateLabel(val.since)}` : ""}`
                      : c.valuationB
                        ? c.valuationDate
                          ? `As of ${roundDateLabel(c.valuationDate)}`
                          : "As reported"
                        : "Not disclosed by the company"}
                  {c.valuationSourceUrl && (
                    <>
                      {" · "}
                      <ExtLink href={c.valuationSourceUrl}>source</ExtLink>
                    </>
                  )}
                </div>
              </div>
              <div>
                <div className="k">Total raised</div>
                <div className="v">{c.totalRaised ? money(c.totalRaised) : "Not reported"}</div>
                <div className="s">
                  All rounds, as reported
                  {c.totalRaisedSourceUrl && (
                    <>
                      {" · "}
                      <ExtLink href={c.totalRaisedSourceUrl}>source</ExtLink>
                    </>
                  )}
                </div>
              </div>
              <div>
                <div className="k">Open roles</div>
                <div className="v">{c.ats ? allRoles.length : "No board"}</div>
                <div className="s">{c.ats ? `NYC business roles of ${c.openRolesTotal ?? "?"} on the board` : "No public job board found"}</div>
              </div>
            </div>
            <div className="small muted" style={{ marginTop: 8, display: "flex", gap: 12, flexWrap: "wrap" }}>
              {c.investors && <span>Investors: {c.investors}</span>}
              <Source href={c.sourceUrl} verified={c.lastVerified} label={`Funding: ${c.dataSource || "source"}`} />
            </div>
          </section>

          {/* Momentum: facts only, no score */}
          <section aria-labelledby="h-mom">
            <h2 id="h-mom" className="sec-title">
              Momentum <span style={{ textTransform: "none", letterSpacing: 0, fontWeight: 400 }}>· facts only, no score</span>
            </h2>
            <div className="momentum">
              <div>
                <div className="v">{months === null ? "Not known" : months === 0 ? "This month" : `${months} ${months === 1 ? "month" : "months"}`}</div>
                <div className="k">since the last round{c.lastRoundDate ? ` (${roundDateLabel(c.lastRoundDate)})` : ""}</div>
              </div>
              <div>
                <div className="v">{val ? `${val.ratio.toFixed(1)}×` : step ? `${step.toFixed(1)}×` : firstRound ? "First round" : "Not disclosed"}</div>
                <div className="k">
                  {val
                    ? `valuation, ${billions(val.from)} → ${billions(val.to)}`
                    : step
                      ? `step-up from the ${c.priorRoundLabel ?? "prior round"}${c.priorRoundDate ? ` (${roundDateLabel(c.priorRoundDate)})` : ""}: ${money(c.priorRoundSize!)} → ${money(c.lastRoundSize!)}`
                      : firstRound
                        ? "no earlier priced round disclosed"
                        : "step-up: the prior round's size wasn't disclosed"}
                </div>
              </div>
              <div>
                <div className="v">{newRoles}</div>
                <div className="k">NYC business {newRoles === 1 ? "role" : "roles"} posted in the last 30 days</div>
              </div>
            </div>
          </section>

          {/* What they're hiring for */}
          <section aria-labelledby="h-hiring">
            <h2 id="h-hiring" className="sec-title">
              What they're hiring for
            </h2>
            {allRoles.length > 0 && (
              <div className="rolefilters" role="group" aria-label="Filter roles">
                <div className="chips">
                  <button type="button" className="chip" aria-pressed={!activeFns.length} onClick={() => setFnFilter([])}>
                    All functions · {allRoles.length}
                  </button>
                  {hired.map((f) => {
                    const on = activeFns.includes(f);
                    return (
                      <button
                        type="button"
                        key={f}
                        className={`chip${targets.includes(f) ? " mine" : ""}`}
                        aria-pressed={on}
                        title={targets.includes(f) ? "One of your target functions" : undefined}
                        onClick={() => setFnFilter(on ? activeFns.filter((x) => x !== f) : [...activeFns, f])}
                      >
                        {fnShort(f)} · {allRoles.filter((r) => r.functionId === f).length}
                      </button>
                    );
                  })}
                </div>
                {typesHere.length > 1 && (
                  <div className="chips">
                    {typesHere.map((t) => (
                      <button
                        type="button"
                        key={t}
                        className="chip"
                        aria-pressed={typeFilter.includes(t)}
                        onClick={() => setTypeFilter(typeFilter.includes(t) ? typeFilter.filter((x) => x !== t) : [...typeFilter, t])}
                      >
                        {t} · {allRoles.filter((r) => r.jobType === t).length}
                      </button>
                    ))}
                  </div>
                )}
                <span className="small muted">
                  Showing {listed.length} of {allRoles.length}
                  {fnFilter === null && activeFns.length ? " · filtered to your functions" : ""}
                </span>
              </div>
            )}
            {listed.length ? (
              <div className="roles">
                {shownRoles.map((r) => (
                  <RoleRow key={r.id} r={r} needsVisa={needsVisa} cbsHere={cbsByFn.get(r.functionId ?? "")} onFlag={() => setFlag({ type: "Role", id: r.id })} />
                ))}
                {listed.length > shownRoles.length && (
                  <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setShowAll(true)}>
                    Show all {listed.length} roles
                  </button>
                )}
              </div>
            ) : (
              <div className="empty">
                <b style={{ color: "var(--ink)" }}>{allRoles.length ? "No roles match these filters." : c.ats ? "No business roles posted in New York right now." : "No public job board found."}</b> Many startups hire before they post, so the people below are
                your best way in.
              </div>
            )}
            <div className="small muted" style={{ marginTop: 8 }}>
              {c.ats ? `Pulled from ${c.name}'s own job board (${c.ats}), New York and remote US only.` : "Roles come from each company's own job board."}{" "}
              {c.careersUrl && (
                <ExtLink href={c.careersUrl} className="src">
                  Careers page
                </ExtLink>
              )}
              {c.rolesRefreshedAt && ` · Checked ${verifiedLabel(c.rolesRefreshedAt)}`}
            </div>
          </section>

          {/* Your CBS ties and people cards */}
          <section aria-labelledby="h-ties">
            <h2 id="h-ties" className="sec-title">
              Your CBS ties
            </h2>
            {pattern && (
              <div className="pattern" role="note" aria-label="What the CBS people here have in common">
                <span className="pattern-ico" aria-hidden="true">✦</span>
                <div>
                  <div className="eyebrow">What the CBS people here have in common</div>
                  <p className="ptext">
                    {pattern.text}.{pattern.detail ? ` ${pattern.detail}.` : ""}
                  </p>
                  <p className="small muted">A fact from their profiles, not a recommendation.</p>
                </div>
              </div>
            )}
            <div className="tiecounts" style={{ marginBottom: 14 }}>
              <div>
                <div className="n">{counts.cbs}</div>
                <div className="l">CBS people here</div>
              </div>
              <div>
                <div className="n">{counts.yourFunction}</div>
                <div className="l">in a function you want</div>
              </div>
              <div>
                <div className="n">{counts.speakers}</div>
                <div className="l">spoke at CBS</div>
              </div>
              <div>
                <div className="n">{counts.peers}</div>
                <div className="l">classmates who worked here</div>
              </div>
            </div>
            {cards.length ? (
              <div className="people">
                {cards.map((d) => (
                  <PersonCard key={d.person.id} data={d} />
                ))}
              </div>
            ) : (
              <div className="empty" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <b style={{ color: "var(--ink)" }}>No CBS people listed here yet</b>
                <span>
                  {c.cbsLookup === "done"
                    ? `LinkedIn didn't list anyone with CBS on their profile at ${c.name} when we checked. That can mean "not found", not "no alumni".`
                    : `We couldn't match a LinkedIn page for ${c.name}, so CBS people here aren't listed yet.`}
                </span>
                <ol style={{ margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 4 }}>
                  <li>
                    {joined ? (
                      "You're on the CBS interest list, so CBS can share your resume with the team."
                    ) : (
                      <>
                        <button className="linkbtn" onClick={() => setJoining(true)}>
                          Join the CBS interest list
                        </button>{" "}
                        so CBS can share your resume with the team.
                      </>
                    )}
                  </li>
                  <li>Ask the CMC or the club closest to {c.sector.toLowerCase()} whether they know someone on the team.</li>
                </ol>
              </div>
            )}

            {(dataPeers.length > 0 || studentPeers.length > 0) && (
              <div className="peers">
                <div className="sec-title" style={{ marginTop: 18 }}>
                  Classmates who worked here
                </div>
                <p className="small muted" style={{ marginTop: -4, marginBottom: 10 }}>
                  Current CBS students. The lowest-stakes first ask: they can tell you what the team is like.
                </p>
                <div className="people">
                  {dataPeers.map(({ person, position }) => (
                    <article key={person.id} className="card person">
                      <Avatar name={person.name} tone="peer" />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                          <button className="linkbtn nm" style={{ color: "var(--ink)", textDecoration: "none" }} onClick={() => openPeer(person.id)}>
                            {person.name}
                          </button>
                          <span className="pill peer">Classmate</span>
                        </div>
                        <div className="ttl">{displayTitle(person, position)}</div>
                        <div className="small muted">Current CBS student</div>
                        <div className="cardsrc">
                          <ExtLink href={position.sourceUrl}>LinkedIn</ExtLink> · verified {fmtDate(position.lastVerified, { month: "short", day: "numeric" })}
                        </div>
                      </div>
                      <div className="side">
                        <button className="btn sm" onClick={() => openPeer(person.id)}>
                          Draft message
                        </button>
                      </div>
                    </article>
                  ))}
                  {studentPeers.map((p) => (
                    <article key={p.userId} className="card person">
                      <Avatar name={p.name} tone="peer" />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                          <b>{p.name}</b>
                          <span className="pill peer">Classmate</span>
                        </div>
                        <div className="ttl">Worked or interned at {c.name}</div>
                        <div className="small muted">
                          CBS {p.program ?? ""} {p.classYear ? `'${p.classYear.slice(-2)}` : ""} · opted in to be asked
                        </div>
                      </div>
                      <div className="side small muted">Find them in the CBS directory</div>
                    </article>
                  ))}
                </div>
              </div>
            )}

            <div className="honest small muted" style={{ marginTop: 12 }}>
              {c.cbsLookup === "done" && c.cbsPeopleFound !== null && c.cbsPeopleFound > shownCbs && (
                <p>
                  {Icon.shield()} LinkedIn lists {c.cbsPeopleFound} {c.cbsPeopleFound === 1 ? "person" : "people"} with CBS on their profile here. We show {shownCbs}: the others are investors, board
                  members, advisors, former staff, or programs that aren't CBS degrees (such as a single audited course).
                </p>
              )}
              <p>
                {TIE_RULE.summary} {TIE_RULE.sources}
              </p>
            </div>
          </section>
        </div>

        <aside className="sticky-side">
          {joined ? (
            <div className="interest joined">
              <h3>{Icon.check()} You're on the CBS interest list</h3>
              <p>
                Joined {fmtDate(joined.joined, { month: "short", day: "numeric" })}
                {joined.resumeName ? ` with ${joined.resumeName}` : ""}.
              </p>
              <Link to={`/companies/${c.id}/interest`} className="btn ghost sm" style={{ alignSelf: "flex-start" }}>
                View or remove
              </Link>
            </div>
          ) : (
            <div className="interest">
              <h3>Interested in {c.name}?</h3>
              <p>Join the CBS interest list. CBS can share it with {c.name} as one package. Any student can join, with no screening.</p>
              <button className="btn accent" onClick={() => setJoining(true)}>
                I'm interested: add me to the list
              </button>
            </div>
          )}

          <div className="panel stagebox">
            <h2 style={{ fontSize: 17 }}>In your pipeline</h2>
            {saved ? (
              <>
                {roleTracks.filter((t) => t.companyId === c.id).length > 0 && (
                  <div className="small" style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {roleTracks
                      .filter((t) => t.companyId === c.id)
                      .map((t) => (
                        <span key={t.roleId} className="pill">
                          {t.roleTitle}: {t.status}
                        </span>
                      ))}
                  </div>
                )}
                {mine.length > 0 ? (
                  <div className="history">
                    {mine.slice(0, 4).map((i) => (
                      <div key={i.id} className="h">
                        <time>{fmtDate(i.date, { month: "short", day: "numeric" })}</time>
                        {i.type} · {db.people.find((p) => p.id === i.personId)?.name}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="small muted">No outreach logged yet. Draft a message to someone below.</p>
                )}
                <Link to="/pipeline" className="linkbtn small">
                  Open in my pipeline
                </Link>
              </>
            ) : (
              <>
                <p className="small muted">Save {c.name} to track every touchpoint, from first message to coffee chat.</p>
                <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => toggleSave(c.id)}>
                  {Icon.heart(false)} Save
                </button>
              </>
            )}
          </div>

          <div className="panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <h2 style={{ fontSize: 17 }}>Is something wrong?</h2>
            <p className="small muted">Roles refresh regularly from {c.name}'s job board; funding comes from the cited source. Tell us if anything is off.</p>
            <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setFlag({ type: "Company", id: c.id })}>
              {Icon.flag()} Flag something wrong
            </button>
          </div>
        </aside>
      </div>

      {flag && <FlagDialog companyId={c.id} initial={flag} onClose={() => setFlag(null)} />}
      {joining && <InterestDialog companyId={c.id} onClose={() => setJoining(false)} />}
    </>
  );
}

function RoleRow({ r, onFlag, needsVisa, cbsHere }: { r: Role; onFlag: () => void; needsVisa?: boolean; cbsHere?: string[] }) {
  const status = roleStatus(r);
  const mapped = r.functionId && !FN_WORDS[r.functionId]?.test(r.titleAsPosted);
  return (
    <div className={`role${status === "Unverified" ? " unverified" : ""}`}>
      <div style={{ minWidth: 0 }}>
        <h4>{r.titleAsPosted}</h4>
        <div className="map">
          {r.functionId ? (mapped ? <>Posted as "{r.titleAsPosted.trim()}". Bridge reads it as <b>{fnName(r.functionId)}</b>.</> : fnName(r.functionId)) : "Business role"}
          {r.location ? ` · ${r.location}` : ""}
        </div>
      </div>
      <div className="right">
        {status === "Live" ? <span className="pill good">Live</span> : <span className="pill grey" title={`Not re-verified in the last ${UNVERIFIED_AFTER_DAYS} days`}>Unverified</span>}
      </div>
      {cbsHere && cbsHere.length > 0 && (
        <p className="small cbshere" style={{ gridColumn: "1 / -1" }}>
          {Icon.people()} {cbsHere.length === 1 ? `${cbsHere[0]}, a CBS person here, works` : `${cbsHere.slice(0, -1).join(", ")} and ${cbsHere[cbsHere.length - 1]}, CBS people here, work`} in this function
        </p>
      )}
      {needsVisa && r.visaStated === "No" && (
        <p className="small" style={{ gridColumn: "1 / -1", color: "var(--crit)" }}>
          This posting states no visa sponsorship, and you said you need it.
        </p>
      )}
      <div className="terms">
        <span>
          <b>{r.jobType}</b>
        </span>
        <span title={r.payEvidence ?? undefined}>{r.payStated ? `Pay: ${r.payStated}` : "Pay not stated"}</span>
        <span title={r.visaEvidence ? `"${r.visaEvidence}"` : "The posting doesn't say"}>
          <VisaLabel v={r.visaStated} />
        </span>
        <ExtLink href={r.postingUrl}>View posting {Icon.ext()}</ExtLink>
        <span>
          {r.postedDate ? `Posted ${fmtDate(r.postedDate, { month: "short", day: "numeric" })} · ` : ""}Verified {verifiedLabel(r.lastVerified)}
        </span>
        <button className="linkbtn small" style={{ color: "var(--muted)" }} onClick={onFlag}>
          Flag
        </button>
      </div>
    </div>
  );
}

/** The company's CBS history: info sessions and HQ visits (recruiting), plus talks and panels (speaking only), and who came. */
function CbsHistory({ items, name, openPerson }: { items: CompanyEngagement[]; name: string; openPerson: (id: string) => void }) {
  const { db } = useBridge();
  const years = [...new Set(items.map((e) => e.academicYear ?? "Date not listed"))];
  const types = [...new Set(items.map((e) => e.type))];
  return (
    <section className="history-band" aria-labelledby="h-history">
      <div className="eyebrow" id="h-history">
        {name} at CBS
      </div>
      <p className="ptext small-head">
        {items.length} CBS {items.length === 1 ? "event" : "events"} in {years.length} {years.length === 1 ? "year" : "years"}: {types.map((t) => `${items.filter((e) => e.type === t).length} ${/^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t}${items.filter((e) => e.type === t).length === 1 ? "" : "s"}`).join(" and ")}.
      </p>
      <div className="hist">
        {years.map((y) => (
          <div key={y} className="hcol">
            <div className="hyear">{y.replace("-", "–")}</div>
            {items
              .filter((e) => (e.academicYear ?? "Date not listed") === y)
              .map((e) => (
                <div key={e.id} className={`hitem ${e.type === "HQ visit" ? "visit" : "session"}`}>
                  <b>
                    {e.type}
                    {isUpcoming(e.eventDate) && <span className="pill up">Upcoming</span>}
                  </b>
                  {(e.title || e.eventDate) && (
                    <span className="small">
                      {[e.title, e.eventDate && (e.eventDate.length >= 10 ? fmtDate(e.eventDate, { month: "short", day: "numeric", year: "numeric" }) : roundDateLabel(e.eventDate))].filter(Boolean).join(" · ")}
                    </span>
                  )}
                  <span className="small muted">
                    {[e.organizer && `with the ${e.organizer}`, e.location].filter(Boolean).join(" · ")}
                  </span>
                  {e.people.length > 0 && (
                    <span className="small">
                      {isUpcoming(e.eventDate) ? "Speaking" : "Came"}:{" "}
                      {e.people.map((pid, i) => {
                        const p = db.people.find((x) => x.id === pid);
                        return p ? (
                          <span key={pid}>
                            {i > 0 && ", "}
                            <button className="linkbtn" onClick={() => openPerson(pid)}>
                              {p.name}
                            </button>
                          </span>
                        ) : null;
                      })}
                    </span>
                  )}
                  {e.sourceUrl && (
                    <ExtLink href={e.sourceUrl} className="small">
                      Event page
                    </ExtLink>
                  )}
                </div>
              ))}
          </div>
        ))}
      </div>
    </section>
  );
}
