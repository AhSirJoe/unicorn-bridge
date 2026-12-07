import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useBridge, useToast } from "../lib/store";
import { FUNCTIONS, SECTORS, fnName, fnShort } from "../data/helpers";
import type { Company, JobType, VisaStated } from "../data/types";
import { isRecruitingEvent, FUNDING_BANDS, billions, cbsCountLabel, money, roundDateLabel, stepUp, valuationChange } from "../lib/compute";
import { SORTS, companyRows, inSectors, sortRows } from "../lib/match";
import { CompanyLogo, Dialog, TiePill, VisaLabel } from "../components/ui";
import { Icon } from "../components/icons";

const STAGES: { id: string; label: string; test: (c: Company) => boolean }[] = [
  { id: "early", label: "Seed to Series B", test: (c) => /seed|series [ab]\b/i.test(c.stage ?? "") },
  { id: "growth", label: "Series C or D", test: (c) => /series [cd]\b/i.test(c.stage ?? "") },
  { id: "late", label: "Series E and later", test: (c) => /series [e-z]\b/i.test(c.stage ?? "") },
  { id: "other", label: "Venture or not reported", test: (c) => !c.stage || /venture/i.test(c.stage) },
];
const TYPES: JobType[] = ["Full-time", "Internship", "Part-time"];
const VISAS: { v: VisaStated; label: string }[] = [
  { v: "Yes", label: "Stated yes" },
  { v: "No", label: "Stated no" },
  { v: "Not stated", label: "Not stated" },
];

/** Screen 2: find companies worth pursuing. Set-up answers apply by default (P1, P3). */
export default function Directory() {
  const { db, profile, savedFor, toggleSave } = useBridge();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [sheet, setSheet] = useState(false);
  const targets = profile?.targetFunctions ?? [];
  const visaDefault: string[] = profile?.needsVisa ? ["Yes", "Not stated"] : [];

  // A missing param means "use my set-up"; "any" means the student cleared it.
  const listParam = (k: string, dflt: string[]) => {
    const v = params.get(k);
    return v === null ? dflt : v === "any" ? [] : v.split(",");
  };
  const fns = listParam("fn", targets);
  const visas = listParam("visa", visaDefault);
  const stages = listParam("stage", []);
  const types = listParam("type", []);
  const fund = params.get("fund") ?? "";
  const unicorn = params.get("unicorn") === "1";
  const withPeople = params.get("people") === "1";
  // "Open roles now": a live role in the selected functions (and job types), not just a function the company hires for.
  const hiringNow = params.get("hiring") === "1";
  const sectors = listParam("sec", profile?.sectors ?? []);
  const q = params.get("q") ?? "";
  const sort = params.get("sort") ?? "ties";

  const set = (entries: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(entries).forEach(([k, v]) => (v === null || v === "" ? next.delete(k) : next.set(k, v)));
    setParams(next, { replace: true });
  };
  const toggle = (k: string, list: string[], id: string) => {
    const nextList = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    set({ [k]: nextList.length ? nextList.join(",") : "any" });
  };

  const all = useMemo(() => companyRows(db, profile), [db, profile]);
  const rows = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const minRaised = FUNDING_BANDS.find((b) => b.id === fund)?.min ?? 0;
    return sortRows(
      all
        // Companies with no public job board stay in: many hire before they post.
        .filter((x) => !fns.length || !x.c.ats || fns.some((f) => x.hired.includes(f)))
        .filter((x) => !stages.length || STAGES.some((s) => stages.includes(s.id) && s.test(x.c)))
        .filter((x) => !types.length || types.some((t) => x.types.includes(t)))
        .filter((x) => !visas.length || visas.includes(x.visa))
        .filter((x) => inSectors(x.c, sectors))
        .filter((x) => !minRaised || (x.c.totalRaised ?? 0) >= minRaised)
        .filter((x) => !unicorn || (x.c.valuationB ?? 0) >= 1)
        .filter((x) => !withPeople || x.ties > 0 || x.peers.length > 0)
        .filter((x) => !hiringNow || x.live.some((r) => (!fns.length || (r.functionId && fns.includes(r.functionId))) && (!types.length || types.includes(r.jobType))))
        .filter((x) => !ql || [x.c.name, x.c.oneLiner, x.c.sector, x.c.hq, x.c.investors ?? "", ...x.live.map((r) => r.titleAsPosted), ...x.hired.map(fnName)].join(" ").toLowerCase().includes(ql)),
      sort
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, fns.join(), stages.join(), types.join(), visas.join(), sectors.join(), fund, unicorn, withPeople, hiringNow, q, sort]);

  const usingTargets = params.get("fn") === null && targets.length > 0;
  const usingVisa = params.get("visa") === null && !!profile?.needsVisa;
  const nFilters = fns.length + stages.length + types.length + visas.length + sectors.length + (fund ? 1 : 0) + (unicorn ? 1 : 0) + (withPeople ? 1 : 0) + (hiringNow ? 1 : 0);
  const clearAll = () => set({ fn: "any", visa: "any", sec: "any", stage: null, type: null, fund: null, unicorn: null, people: null, hiring: null, q: null });

  const filters = (
    <>
      <div className="filters-top">
        <span className="sec-title" style={{ margin: 0 }}>
          Filters{nFilters > 0 ? ` · ${nFilters}` : ""}
        </span>
        <button className="linkbtn small" onClick={clearAll} disabled={nFilters === 0}>
          Clear all
        </button>
      </div>
      <div className="grp">
        <div className="sec-title" style={{ margin: 0 }}>
          Function hired
        </div>
        <div className="chips">
          {FUNCTIONS.map((f) => (
            <button key={f.id} className="chip" aria-pressed={fns.includes(f.id)} onClick={() => toggle("fn", fns, f.id)} title={f.definition}>
              {f.short}
            </button>
          ))}
        </div>
        <div className="chips">
          <button className="chip" aria-pressed={hiringNow} onClick={() => set({ hiring: hiringNow ? null : "1" })} title="Only companies with a live posting in the functions above right now">
            Open roles now
          </button>
        </div>
      </div>
      <div className="grp">
        <div className="sec-title" style={{ margin: 0 }}>
          People
        </div>
        <div className="chips">
          <button className="chip" aria-pressed={withPeople} onClick={() => set({ people: withPeople ? null : "1" })}>
            Has CBS people or classmates
          </button>
        </div>
      </div>
      <div className="grp">
        <div className="sec-title" style={{ margin: 0 }}>
          Sector
        </div>
        <div className="chips">
          {SECTORS.map((x) => (
            <button key={x.id} className="chip" aria-pressed={sectors.includes(x.id)} onClick={() => toggle("sec", sectors, x.id)}>
              {x.name}
            </button>
          ))}
        </div>
      </div>
      <div className="grp">
        <div className="sec-title" style={{ margin: 0 }}>
          Total raised
        </div>
        <div className="chips">
          {FUNDING_BANDS.map((b) => (
            <button key={b.id} className="chip" aria-pressed={fund === b.id} onClick={() => set({ fund: fund === b.id ? null : b.id })}>
              {b.label}
            </button>
          ))}
          <button className="chip" aria-pressed={unicorn} onClick={() => set({ unicorn: unicorn ? null : "1" })}>
            Valued $1B+
          </button>
        </div>
      </div>
      <div className="grp">
        <div className="sec-title" style={{ margin: 0 }}>
          Visa sponsorship
        </div>
        <div className="chips">
          {VISAS.map(({ v, label }) => (
            <button key={v} className="chip" aria-pressed={visas.includes(v)} onClick={() => toggle("visa", visas, v)}>
              {label}
            </button>
          ))}
        </div>
        <span className="small muted">As stated on live postings only.</span>
      </div>
      <div className="grp">
        <div className="sec-title" style={{ margin: 0 }}>
          Job type
        </div>
        <div className="chips">
          {TYPES.map((t) => (
            <button key={t} className="chip" aria-pressed={types.includes(t)} onClick={() => toggle("type", types, t)}>
              {t}
            </button>
          ))}
        </div>
      </div>
      <div className="grp">
        <div className="sec-title" style={{ margin: 0 }}>
          Round
        </div>
        <div className="chips">
          {STAGES.map((s) => (
            <button key={s.id} className="chip" aria-pressed={stages.includes(s.id)} onClick={() => toggle("stage", stages, s.id)}>
              {s.label}
            </button>
          ))}
        </div>
        <span className="small muted">Round names can mislead: some seed rounds value a company at $1B+. Total raised is the better signal.</span>
      </div>
    </>
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>NYC startups</h1>
          <p>
            {db.companies.length} venture-backed New York companies, {db.roles.length.toLocaleString()} live business roles pulled from their own job boards
            {db.rolesRefreshedAt ? ` (checked ${new Date(db.rolesRefreshedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })})` : ""}. Start from the company, so a role is never missed because of what it's called.
          </p>
        </div>
      </div>

      <div className="dir">
        <aside className="filters" aria-label="Filters">
          {filters}
        </aside>

        <section>
          <div className="toolbar">
            <input className="input" type="search" placeholder="Search companies, sectors or posted titles" value={q} onChange={(e) => set({ q: e.target.value })} aria-label="Search companies" />
            <button className="btn ghost filters-btn" onClick={() => setSheet(true)}>
              Filters{nFilters ? ` (${nFilters})` : ""}
            </button>
            <label className="sortlbl">
              <span className="small muted">Sort</span>
              <select className="select" value={sort} onChange={(e) => set({ sort: e.target.value })} aria-label="Sort companies">
                {SORTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {(usingTargets || usingVisa) && (
            <div className="applied">
              <span>
                Matched to your set-up:{" "}
                {usingTargets && (
                  <>
                    hiring for <b>{targets.map(fnName).join(" or ")}</b>
                  </>
                )}
                {usingTargets && usingVisa && ", "}
                {usingVisa && <>hiding companies whose roles state no visa sponsorship</>}.
              </span>
              <button className="linkbtn small" onClick={() => set({ fn: "any", visa: "any" })}>
                Show all companies
              </button>
            </div>
          )}

          <div className="toolbar">
            <span className="count">
              {rows.length} {rows.length === 1 ? "company" : "companies"}
            </span>
          </div>

          <div className="colist">
            {rows.length === 0 && (
              <div className="empty">
                No companies match these filters.{" "}
                <button className="linkbtn" onClick={clearAll}>
                  Clear all filters
                </button>
              </div>
            )}
            {rows.map(({ c, best, hired, visa, live, targetRoles, peers }) => {
              const saved = !!savedFor(c.id);
              const step = stepUp(c);
              const val = valuationChange(c);
              return (
                <article key={c.id} className="card co" style={{ position: "relative" }}>
                  <CompanyLogo name={c.name} />
                  <div style={{ minWidth: 0 }}>
                    <div className="top">
                      <h3>
                        <Link to={`/companies/${c.id}`} style={{ color: "inherit", textDecoration: "none" }} className="stretch">
                          {c.name}
                        </Link>
                      </h3>
                      <span className="small muted">{[c.stage, roundDateLabel(c.lastRoundDate)].filter(Boolean).join(" · ")}</span>
                    </div>
                    <p className="one">{c.oneLiner}</p>
                    <div className="money">
                      {c.lastRoundSize ? (
                        <span>
                          <b>{money(c.lastRoundSize)}</b> last round
                        </span>
                      ) : null}
                      {c.totalRaised ? (
                        <span>
                          <b>{money(c.totalRaised)}</b> raised
                        </span>
                      ) : null}
                      {c.valuationB ? (
                        <span>
                          <b>{c.valuationEstimate ? "~" : ""}{billions(c.valuationB)}</b> {c.valuationEstimate ? "valuation (est.)" : "valuation"}
                        </span>
                      ) : null}
                      {val ? (
                        val.ratio >= 1.5 && <span>{val.ratio.toFixed(1)}× valuation step-up</span>
                      ) : (
                        step !== null && step >= 1.5 && <span>{step.toFixed(1)}× step-up</span>
                      )}
                    </div>
                    <div className="tags">
                      {hired.map((f) => (
                        <span key={f} className={`tag${targets.includes(f) ? " mine" : ""}`} title={targets.includes(f) ? "One of your target functions" : undefined}>
                          {fnShort(f)}
                        </span>
                      ))}
                      {!c.ats && <span className="tag">No public job board</span>}
                      {((evs) => {
                        const rec = evs.filter((e) => isRecruitingEvent(e.type));
                        const n = rec.length || evs.length;
                        if (!n) return null;
                        const label = rec.length
                          ? `Recruits at CBS · ${n} ${n === 1 ? "info session or visit" : "info sessions and visits"}`
                          : `Spoke at CBS · ${n} ${n === 1 ? "event" : "events"}`;
                        return (
                          <span
                            className={`tag${rec.length ? " cbsdna" : ""}`}
                            title={rec.length ? "Has held info sessions or hosted visits for CBS students" : "Someone from the company spoke at a CBS or club event. Not a recruiting event."}
                          >
                            {label}
                          </span>
                        );
                      })(db.engagements.filter((e) => e.companyId === c.id))}
                    </div>
                    <div className="meta">
                      <span className="ties">
                        {Icon.people()} {cbsCountLabel(c.id, db)}
                        {peers.length ? ` · ${peers.length} ${peers.length === 1 ? "classmate" : "classmates"}` : ""}
                      </span>
                      <VisaLabel v={visa} />
                      <span>
                        {targetRoles.length
                          ? `${targetRoles.length} ${targetRoles.length === 1 ? "role" : "roles"} in your functions`
                          : live.length
                            ? `${live.length} open business ${live.length === 1 ? "role" : "roles"}`
                            : c.ats
                              ? "No NYC business roles posted"
                              : "Careers page only"}
                      </span>
                      {best ? <TiePill tie={best.tie} suffix=" for you" /> : peers.length ? <span className="pill peer">Classmate path</span> : <span className="pill none">No CBS path yet</span>}
                    </div>
                  </div>
                  <div className="side">
                    <button
                      className={`heart${saved ? " on" : ""}`}
                      style={{ position: "relative", zIndex: 2 }}
                      aria-pressed={saved}
                      aria-label={saved ? `Remove ${c.name} from my pipeline` : `Save ${c.name} to my pipeline`}
                      title={saved ? "Saved to your pipeline" : "Save to your pipeline"}
                      onClick={() => {
                        toggleSave(c.id);
                        toast(saved ? `${c.name} removed from your pipeline` : `${c.name} saved to your pipeline`);
                      }}
                    >
                      {Icon.heart(saved)}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </div>

      {sheet && (
        <Dialog title="Filters" onClose={() => setSheet(false)}>
          <div className="filters sheet-filters">{filters}</div>
          <button className="btn accent" onClick={() => setSheet(false)}>
            Show {rows.length} {rows.length === 1 ? "company" : "companies"}
          </button>
        </Dialog>
      )}
    </>
  );
}
