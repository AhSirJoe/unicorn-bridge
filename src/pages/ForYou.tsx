import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useBridge } from "../lib/store";
import { fnName } from "../data/helpers";
import { billions, displayTitle, money, roundDateLabel, verifiedLabel } from "../lib/compute";
import { companyRows, forYou, mapGroups } from "../lib/match";
import { Avatar, CompanyLogo, TiePill, VisaLabel } from "../components/ui";
import { tieClass } from "../lib/compute";
import { Icon } from "../components/icons";
import { NetSvg } from "../components/NetSvg";
import { BusyTag } from "../components/PersonCard";

/** The first screen after set-up: companies hiring in your functions where someone there has a warm or strong tie to you. */
export default function ForYou() {
  const { db, user, profile, mySaved } = useBridge();
  const [params, setParams] = useSearchParams();
  const [more, setMore] = useState(false);
  const rows = useMemo(() => companyRows(db, profile), [db, profile]);
  const doors = useMemo(() => forYou(rows, profile), [rows, profile]);
  const groups = useMemo(() => mapGroups(db, profile, { minStrength: 2, hiringOnly: true, limit: 10, perCompany: 3 }), [db, profile]);
  const savedIds = new Set(mySaved.map((s) => s.companyId));
  const targets = (profile?.targetFunctions ?? []).map((f) => fnName(f));
  const roleCount = doors.reduce((n, d) => n + d.row.targetRoles.length, 0);
  // Top 3: your strongest ties first, then the most recent round (both facts about you and the company, not a score).
  const top = useMemo(() => [...doors].sort((a, b) => b.person.tie.strength - a.person.tie.strength).slice(0, 3), [doors]);
  const rest = doors.filter((d) => !top.includes(d));
  const shown = more ? rest : rest.slice(0, 6);
  const openPerson = (id: string) => {
    const next = new URLSearchParams(params);
    next.set("person", id);
    setParams(next);
  };

  return (
    <>
      <div className="page-head fy-head">
        <div>
          <div className="eyebrow">For you</div>
          <h1>{user?.firstName ? `${user.firstName}, your top 3 ways in` : "Your top 3 ways in"}</h1>
          <p className="small muted">
            {doors.length} {doors.length === 1 ? "company" : "companies"} hiring in your {targets.length === 1 ? "function" : `${targets.length} functions`}, each with a warm or strong CBS tie · {roleCount} live roles
            {db.rolesRefreshedAt ? `, checked ${verifiedLabel(db.rolesRefreshedAt)}` : ""} ·{" "}
            <Link to="/setup" title={targets.join(", ")}>
              Edit set-up
            </Link>
          </p>
        </div>
        <Link to="/companies" className="btn ghost sm">
          Browse all {db.companies.length} companies
        </Link>
      </div>

      {doors.length > 0 && (
        <div className="fy-top">
          <ol className="top3" aria-label="Your top 3 companies">
            {top.map(({ row, person }, i) => {
              const r = row.targetRoles[0];
              const first = person.person.name.split(" ")[0];
              return (
                <li key={row.c.id} className="card t3">
                  <span className="t3-n">{i + 1}</span>
                  <div className="t3-body">
                    <div className="t3-co">
                      <CompanyLogo name={row.c.name} size="sm" />
                      <div style={{ minWidth: 0 }}>
                        <Link to={`/companies/${row.c.id}`} className="door-co">
                          {row.c.name}
                        </Link>
                        <div className="small muted">
                          {[row.c.stage, roundDateLabel(row.c.lastRoundDate), row.c.valuationB ? `valued ${billions(row.c.valuationB)}` : ""].filter(Boolean).join(" · ")}
                        </div>
                      </div>
                    </div>
                    {r && (
                      <div className="t3-role small">
                        <b>{r.titleAsPosted.trim()}</b>
                        {row.targetRoles.length > 1 && <span className="muted"> + {row.targetRoles.length - 1} more for you</span>}
                      </div>
                    )}
                    <div className="t3-person">
                      <Avatar name={person.person.name} tone={tieClass(person.tie)} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                          <b>{person.person.name}</b>
                          <TiePill tie={person.tie} />
                          {person.busy && <BusyTag />}
                        </div>
                        <div className="small muted t3-why">{person.tie.reasons[0]?.text}</div>
                      </div>
                      <button className="btn accent sm" onClick={() => openPerson(person.person.id)}>
                        {Icon.send()} Draft to {first}
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
          {groups.length > 0 && (
            <section className="panel fy-map" aria-label="Your warm paths">
              <div className="fy-map-head">
                <span className="small muted">Your warm paths · closer means a stronger tie</span>
                <Link to="/map" className="small">
                  Full map →
                </Link>
              </div>
              <NetSvg groups={groups} savedIds={savedIds} onPerson={openPerson} onCompany={() => {}} compact />
            </section>
          )}
        </div>
      )}

      {rest.length > 0 && (
        <h2 className="fy-more">
          More ways in <span className="muted">· {rest.length}</span>
        </h2>
      )}
      {doors.length === 0 ? (
        <div className="empty">
          No warm paths match your set-up yet. <Link to="/companies">Browse all companies</Link> or <Link to="/setup">add clubs, past employers and functions</Link> to find more ties.
        </div>
      ) : (
        <div className="doors">
          {shown.map(({ row, person }) => {
            const first = person.person.name.split(" ")[0];
            const roles = row.targetRoles.slice(0, 2);
            return (
              <article key={row.c.id} className="card door">
                <header>
                  <CompanyLogo name={row.c.name} size="sm" />
                  <div style={{ minWidth: 0 }}>
                    <Link to={`/companies/${row.c.id}`} className="door-co">
                      {row.c.name}
                    </Link>
                    <div className="small muted">
                      {[row.c.stage, row.c.lastRoundSize ? `${money(row.c.lastRoundSize)} ${roundDateLabel(row.c.lastRoundDate)}` : roundDateLabel(row.c.lastRoundDate), row.c.valuationB ? `valued ${billions(row.c.valuationB)}` : ""]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </div>
                </header>
                <div className="door-role">
                  <span className="small muted">
                    Hiring · {row.targetRoles.length} {row.targetRoles.length === 1 ? "role" : "roles"} for you
                  </span>
                  {roles.map((r) => (
                    <span key={r.id} className="door-r">
                      <b>{r.titleAsPosted.trim()}</b>
                      <span className="small">
                        {r.payStated ? r.payStated.split("•")[0].trim() : "Pay not stated"}
                        {profile?.needsVisa && (
                          <>
                            {" · "}
                            <VisaLabel v={r.visaStated} />
                          </>
                        )}
                      </span>
                    </span>
                  ))}
                </div>
                <div className="door-person">
                  <Avatar name={person.person.name} tone={tieClass(person.tie)} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                      <b>{person.person.name}</b>
                      <TiePill tie={person.tie} />
                      {person.busy && <BusyTag />}
                    </div>
                    <div className="small" style={{ color: "var(--ink-2)" }}>
                      {displayTitle(person.person, person.position)}
                    </div>
                    <ul className="why">
                      {person.tie.reasons.slice(0, 2).map((r, j) => (
                        <li key={j}>{r.text}</li>
                      ))}
                    </ul>
                  </div>
                </div>
                <button className="btn accent" onClick={() => openPerson(person.person.id)}>
                  {Icon.send()} Draft a message to {first}
                </button>
              </article>
            );
          })}
        </div>
      )}
      {rest.length > shown.length && (
        <div style={{ textAlign: "center", marginTop: 16 }}>
          <button className="btn ghost" onClick={() => setMore(true)}>
            Show {rest.length - shown.length} more
          </button>
        </div>
      )}
    </>
  );
}
