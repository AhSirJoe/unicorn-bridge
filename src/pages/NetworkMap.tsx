import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useBridge } from "../lib/store";
import {displayTitle, roundDateLabel, TIE_RULE, type PersonCardData} from "../lib/compute";
import { mapGroups } from "../lib/match";
import { fnShort } from "../data/helpers";
import { TiePill } from "../components/ui";
import { NetSvg, TieLegend } from "../components/NetSvg";
import { Icon } from "../components/icons";

const LABEL_ORDER = { Strong: 3, Warm: 2, Light: 1, None: 0 } as const;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;


/** Requirement 6: you at the center, the CBS people you can reach, and the companies they open. */
export default function NetworkMap() {
  const { db, profile, mySaved, toggleSave } = useBridge();
  const fns = (profile?.targetFunctions ?? []).map(fnShort);
  const [params, setParams] = useSearchParams();
  const [scope, setScope] = useState<"hiring" | "pipeline">(params.get("scope") === "pipeline" ? "pipeline" : "hiring");
  const [minStrength, setMin] = useState<1 | 2 | 3>(params.get("min") === "1" ? 1 : params.get("min") === "3" ? 3 : 2);
  const [sel, setSel] = useState<string | null>(null);

  const savedIds = useMemo(() => new Set(mySaved.map((s) => s.companyId)), [mySaved]);
  // The map stays readable at 16 companies; the count of all matches is stated above it.
  const allGroups = useMemo(
    () => mapGroups(db, profile, { minStrength, onlyIds: scope === "pipeline" ? savedIds : undefined, hiringOnly: scope === "hiring" }),
    [db, profile, scope, minStrength, savedIds]
  );
  const groups = allGroups.slice(0, 16);
  // The same count Companies shows for "Has CBS people" + "Open roles now" in your functions (any tie strength).
  const hiringAll = useMemo(() => (scope === "hiring" ? mapGroups(db, profile, { minStrength: 1, hiringOnly: true }).length : 0), [db, profile, scope]);
  const companiesLink = `/companies?people=1&hiring=1&sec=any&visa=any${profile?.jobTypes.length ? `&type=${profile.jobTypes.join(",")}` : ""}`;

  const openPerson = (id: string) => {
    const next = new URLSearchParams(params);
    next.set("person", id);
    setParams(next);
  };

  const all = groups.flatMap((g) => g.allCards.map((p) => ({ ...p, company: g.c })));
  const peers = groups.reduce((n, g) => n + g.peers.length, 0);
  const counts = { Strong: all.filter((p) => p.tie.label === "Strong").length, Warm: all.filter((p) => p.tie.label === "Warm").length, Light: all.filter((p) => p.tie.label === "Light").length };
  const top = [...all].sort((a, b) => b.tie.strength - a.tie.strength || b.tie.sharedGround - a.tie.sharedGround || b.tie.cbsLink - a.tie.cbsLink || Number(a.busy) - Number(b.busy)).slice(0, 5);
  const selected = groups.find((g) => g.c.id === sel);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Your network map</h1>
          <p>You're in the center. The closer a person sits, the stronger your tie. Companies sit on the outer ring; the bigger the bubble, the more CBS people and speakers are there.</p>
        </div>
      </div>

      <div className="toolbar" style={{ gap: 14, flexWrap: "wrap" }}>
        <div className="seg" role="group" aria-label="Which companies">
          <button aria-pressed={scope === "hiring"} onClick={() => setScope("hiring")}>
            Hiring in your functions
          </button>
          <button aria-pressed={scope === "pipeline"} onClick={() => setScope("pipeline")}>
            My pipeline ({mySaved.length})
          </button>
        </div>
        <div className="seg" role="group" aria-label="Tie strength">
          <button aria-pressed={minStrength === 1} onClick={() => setMin(1)}>
            All ties
          </button>
          <button aria-pressed={minStrength === 2} onClick={() => setMin(2)}>
            Warm and strong
          </button>
          <button aria-pressed={minStrength === 3} onClick={() => setMin(3)}>
            Strong only
          </button>
        </div>
      </div>

      <p className="small muted scope-note">
        {scope === "hiring" ? (
          <>
            {plural(hiringAll, "company is", "companies are")} hiring in {fns.join(", ") || "your target functions"} where you have a CBS path
            {minStrength > 1 ? ` (${allGroups.length} with a ${minStrength === 3 ? "strong" : "warm or strong"} tie)` : ""}.{" "}
            {allGroups.length > groups.length ? `The map shows the ${groups.length} with your strongest ties. ` : ""}
            <Link to={companiesLink}>See all {hiringAll} on Companies</Link>. Change functions in your set-up.
          </>
        ) : (
          `Only the companies you've saved with ♥${allGroups.length > groups.length ? ` (the ${groups.length} with your strongest ties are on the map)` : ""}. Add or remove them on Companies or any company page.`
        )}
      </p>
      {profile && !profile.pastEmployers.length && (
        <p className="small scope-note" role="note">
          <b>Few Strong ties?</b> Strong takes two things in common. For CBS people, the second is usually a past employer you share, and you haven't added any yet. <Link to="/setup">Add past employers in your set-up</Link> (or upload your resume).
        </p>
      )}

      <div className="netgrid">
        <div className="netbox">
          {groups.length === 0 ? (
            <div className="empty" style={{ margin: 20 }}>
              {scope === "pipeline" ? (
                <>
                  Your pipeline is empty. Save companies from the <Link to="/companies">directory</Link>, or switch to another view.
                </>
              ) : (
                "No ties at this strength yet. Try All ties, or add clubs and past employers in your set-up."
              )}
            </div>
          ) : (
            <NetSvg groups={groups} savedIds={savedIds} selected={sel} onCompany={(id) => setSel(sel === id ? null : id)} onPerson={openPerson} />
          )}
        </div>

        <aside className="panel" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {selected ? (
            <>
              <div>
                <div className="eyebrow">{selected.c.sector}</div>
                <h2 style={{ fontSize: 22, marginTop: 4 }}>{selected.c.name}</h2>
                <p className="small" style={{ color: "var(--ink-2)", marginTop: 4 }}>
                  {selected.c.oneLiner}
                </p>
                <div className="facts" style={{ marginTop: 6 }}>
                  {selected.c.stage && <span>{selected.c.stage}</span>}
                  {selected.c.lastRoundDate && <span>Last round {roundDateLabel(selected.c.lastRoundDate)}</span>}
                  <span>{plural(selected.roles, "open role", "open roles")} in your functions</span>
                </div>
              </div>
              {selected.allCards.length > 0 && <PathList items={selected.allCards} onOpen={openPerson} />}
              {selected.peers.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div className="sec-title" style={{ margin: 0 }}>
                    Classmates who worked here
                  </div>
                  {selected.peers.map((p) => (
                    <button
                      key={p.key}
                      className="card"
                      style={{ textAlign: "left", padding: "10px 12px", display: "flex", flexDirection: "column", gap: 2 }}
                      onClick={() => p.personId && openPerson(p.personId)}
                      disabled={!p.personId}
                    >
                      <span style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                        <b>{p.name}</b>
                        <span className="pill peer">Classmate</span>
                      </span>
                      <span className="small" style={{ color: "var(--ink-2)" }}>
                        {p.title}
                      </span>
                      <span className="small muted">{p.personId ? "The easiest first ask: draft a quick note" : "Opted in to be asked; find them in the CBS directory"}</span>
                    </button>
                  ))}
                </div>
              )}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <Link to={`/companies/${selected.c.id}`} className="btn sm">
                  Open company page
                </Link>
                <button className="btn ghost sm" aria-pressed={savedIds.has(selected.c.id)} onClick={() => toggleSave(selected.c.id)}>
                  {Icon.heart(savedIds.has(selected.c.id))} {savedIds.has(selected.c.id) ? "In your pipeline" : "Save to pipeline"}
                </button>
                <button className="btn ghost sm" onClick={() => setSel(null)}>
                  Show the whole map
                </button>
              </div>
            </>
          ) : (
            <>
              <h2 style={{ fontSize: 20 }}>
                {plural(all.length + peers, "person", "people")} into {plural(groups.length, "company", "companies")}
              </h2>
              <div className="tags">
                <span className="pill strong">{counts.Strong} strong</span>
                <span className="pill warm">{counts.Warm} warm</span>
                {minStrength === 1 && <span className="pill light">{counts.Light} light</span>}
                {peers > 0 && <span className="pill peer">{plural(peers, "classmate", "classmates")}</span>}
              </div>
              {top.length > 0 && (
                <div>
                  <div className="sec-title">Your strongest paths</div>
                  <PathList items={top} onOpen={openPerson} showCompany />
                </div>
              )}
              <p className="small muted">Select a company to see its paths. Select a person to draft a message.</p>
            </>
          )}
          <div style={{ borderTop: "1px solid var(--line)", paddingTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
            <p className="small muted">
              {TIE_RULE.summary} <Link to="/how#ties-strong-warm-and-light">Exactly how ties are counted</Link>
            </p>
            <TieLegend />
          </div>
        </aside>
      </div>
    </>
  );
}

export function PathList({ items, onOpen, showCompany }: { items: (PersonCardData & { company?: { name: string } })[]; onOpen: (id: string) => void; showCompany?: boolean }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {[...items]
        .sort((a, b) => LABEL_ORDER[b.tie.label] - LABEL_ORDER[a.tie.label])
        .map((p) => {
          // Strong means 2+ things in common, so show them both; otherwise the main reason.
          const shared = p.tie.reasons.filter((r) => r.kind === "club" || r.kind === "employer" || r.kind === "function");
          const reason = shared.length >= 2 ? { text: shared.slice(0, 2).map((r) => r.text).join(" · ") } : p.tie.reasons[0];
          return (
            <button key={p.person.id} className="card" style={{ textAlign: "left", padding: "10px 12px", display: "flex", flexDirection: "column", gap: 4 }} onClick={() => onOpen(p.person.id)}>
              <span style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                <b>{p.person.name}</b>
                <TiePill tie={p.tie} />
              </span>
              <span className="small" style={{ color: "var(--ink-2)" }}>
                {displayTitle(p.person, p.position)}
                {showCompany && p.company ? `, ${p.company.name}` : ""}
              </span>
              {reason && <span className="small muted">{reason.text}</span>}
            </button>
          );
        })}
    </div>
  );
}
