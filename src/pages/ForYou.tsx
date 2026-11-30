import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useBridge } from "../lib/store";
import { fnName } from "../data/helpers";
import { billions, displayTitle, money, roundDateLabel, verifiedLabel } from "../lib/compute";
import { companyRows, forYou, mapGroups } from "../lib/match";
import { Avatar, CompanyLogo, TiePill, tieClass, VisaLabel } from "../components/ui";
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
  const shown = more ? doors : doors.slice(0, 6);

  const openPerson = (id: string) => {
    const next = new URLSearchParams(params);
    next.set("person", id);
    setParams(next);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">For you</div>
          <h1>{user?.firstName ? `${user.firstName}, here's your way in` : "Your way in"}</h1>
          <p>
            {doors.length
              ? `${doors.length} ${doors.length === 1 ? "company is" : "companies are"} hiring for ${targets.join(" or ")} right now, and each has a CBS person with a warm or strong tie to you. ${roleCount} live ${roleCount === 1 ? "role" : "roles"} in all.`
              : `Companies hiring for ${targets.join(" or ") || "your target roles"}, each with the warmest CBS person to contact first.`}
          </p>
          {db.rolesRefreshedAt && (
            <p className="small muted" style={{ marginTop: 4 }}>
              Roles checked against each company's job board {verifiedLabel(db.rolesRefreshedAt)}. Listed by most recent funding round.
            </p>
          )}
        </div>
        <Link to="/companies" className="btn ghost">
          Browse all {db.companies.length} companies
        </Link>
      </div>

      {groups.length > 0 && (
        <section className="panel hero-map" aria-labelledby="h-map">
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "baseline" }}>
            <div>
              <h2 id="h-map" style={{ fontSize: 20 }}>
                Your warm paths at a glance
              </h2>
              <p className="small muted" style={{ marginTop: 4 }}>
                Closer means a stronger tie. Select anyone to draft a message.
              </p>
            </div>
            <Link to="/map" className="btn ghost sm">
              Open the full map
            </Link>
          </div>
          <div className="mini-map">
            <NetSvg groups={groups} savedIds={savedIds} onPerson={openPerson} onCompany={() => {}} compact />
          </div>
        </section>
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
      {doors.length > shown.length && (
        <div style={{ textAlign: "center", marginTop: 16 }}>
          <button className="btn ghost" onClick={() => setMore(true)}>
            Show {doors.length - shown.length} more
          </button>
        </div>
      )}
    </>
  );
}
