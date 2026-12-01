import { useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, useBridge, useToast } from "../lib/store";
import { CLUBS, EMPLOYERS, FUNCTIONS, SECTORS, employerKey, employersInText } from "../data/helpers";
import { BridgeMark } from "../components/ui";
import { Icon } from "../components/icons";
import { peopleCards } from "../lib/compute";
import type { JobType, Profile } from "../data/types";

const PROGRAMS = [
  { id: "MBA", label: "MBA" },
  { id: "EMBA", label: "Executive MBA" },
  { id: "MS", label: "MS" },
];
const YEARS = ["2027", "2028", "2029"];
const JOB_TYPES: { id: JobType; label: string; hint: string }[] = [
  { id: "Full-time", label: "Full-time", hint: "after graduation" },
  { id: "Internship", label: "Summer internship", hint: "" },
  { id: "Part-time", label: "Part-time during the semester", hint: "or a scoped project" },
];

/** Screen 1: collect what the message drafter and tie matching need. About two minutes; everything can be changed later. */
export default function Setup() {
  const { user, profile, saveProfile, db, setResumeOnFile } = useBridge();
  const toast = useToast();
  const nav = useNavigate();
  const editing = !!profile;

  const [firstName, setFirst] = useState(user?.firstName ?? "");
  const [lastName, setLast] = useState(user?.lastName ?? "");
  const [program, setProgram] = useState(profile?.program ?? "MBA");
  const [classYear, setYear] = useState(profile?.classYear ?? "2027");
  const [fns, setFns] = useState<string[]>(profile?.targetFunctions ?? []);
  const [types, setTypes] = useState<JobType[]>(profile?.jobTypes ?? []);
  const [sectors, setSectors] = useState<string[]>(profile?.sectors ?? []);
  const [visa, setVisa] = useState<boolean | null>(profile ? profile.needsVisa : null);
  const [clubs, setClubs] = useState<string[]>(profile?.clubs ?? []);
  const [emps, setEmps] = useState<string[]>(profile?.pastEmployers ?? []);
  const [bg, setBg] = useState(profile?.background ?? "");
  const [peerOptIn, setPeer] = useState(profile?.peerOptIn ?? true);
  const [parsing, setParsing] = useState(false);
  const [parsed, setParsed] = useState<null | { file: string; employers: { name: string; title: string; kind: string; start: string; end: string }[]; method: "ai" | "rules" }>(null);
  const [showPaste, setShowPaste] = useState(!!profile?.background);
  const fileRef = useRef<HTMLInputElement>(null);
  const [clubQ, setClubQ] = useState("");
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [openFn, setOpenFn] = useState<string | null>(null);

  const toggle = <T extends string>(list: T[], set: (v: T[]) => void, id: T) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const companyNames = useMemo(() => db.companies.map((c) => c.name), [db.companies]);
  const suggested = useMemo(() => employersInText(bg).filter((n) => !emps.some((e) => employerKey(e) === employerKey(n))), [bg, emps]);
  const clubList = CLUBS.filter((c) => !clubQ || c.name.toLowerCase().includes(clubQ.toLowerCase()));
  const missing = [!firstName.trim() && "your first name", !fns.length && "at least one function", visa === null && "visa sponsorship"].filter(Boolean) as string[];
  const addEmp = (name: string) => setEmps((s) => (s.some((e) => employerKey(e) === employerKey(name)) ? s : [...s, name.trim()]));

  /** Reads the resume on the server and keeps the file privately for interest lists; adds the employers it finds, which the student checks. */
  const readResume = async (file: File) => {
    setParsing(true);
    try {
      const form = new FormData();
      form.set("resume", file);
      const r = await api<{ employers: { name: string; title: string; kind: string; start: string; end: string }[]; background: string; method: "ai" | "rules"; text?: string; stored?: { name: string; size: number } }>("/api/profile/resume", { method: "POST", body: form });
      if (r.stored) setResumeOnFile(r.stored);
      if (r.method === "ai") {
        r.employers.forEach((e) => addEmp(e.name));
        if (!bg.trim() && r.background) setBg(r.background);
        setParsed({ file: file.name, employers: r.employers, method: "ai" });
      } else {
        // Without the AI key, only known employer names are matched; the student confirms each one.
        const names = employersInText(r.text ?? "");
        setParsed({ file: file.name, employers: names.map((n) => ({ name: n, title: "", kind: "", start: "", end: "" })), method: "rules" });
      }
    } catch (x) {
      toast((x as Error).message);
    }
    setParsing(false);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (missing.length) return;
    const next: Omit<Profile, "userId"> = { program, classYear, targetFunctions: fns, jobTypes: types, sectors, needsVisa: !!visa, clubs, pastEmployers: emps, background: bg.trim(), peerOptIn };
    setSaving(true);
    try {
      await saveProfile({ firstName: firstName.trim(), lastName: lastName.trim() }, next);
    } catch (x) {
      toast((x as Error).message);
      setSaving(false);
      return;
    }
    const preview = { ...next, userId: user?.id ?? "" };
    const cards = db.companies.flatMap((c) => peopleCards(c.id, preview, db));
    const strong = cards.filter((p) => p.tie.label === "Strong");
    const strongCos = new Set(strong.map((p) => p.position.companyId)).size;
    const payoff = strong.length
      ? `You have ${strong.length} strong ${strong.length === 1 ? "tie" : "ties"} across ${strongCos} ${strongCos === 1 ? "company" : "companies"}.`
      : `You have CBS people at ${new Set(cards.map((p) => p.position.companyId)).size} companies.`;
    toast(editing ? `Set-up saved. ${payoff}` : payoff);
    if (editing) nav(-1);
    else nav("/map");
  };

  return (
    <div style={{ background: "var(--bg)", minHeight: "100vh" }}>
      <div className="bar">
        <div className="wrap">
          <span className="brand">
            <BridgeMark />
            <b>Unicorn Bridge</b>
          </span>
          <span className="spacer" />
          {editing ? (
            <Link to="/map" className="btn ghost sm">
              Cancel
            </Link>
          ) : (
            <span className="timer">About 2 minutes</span>
          )}
        </div>
      </div>
      <form className="setup" onSubmit={submit} noValidate>
        <div className="eyebrow">{editing ? "Your set-up" : "Set up once"}</div>
        <h1 style={{ marginTop: 6 }}>{profile ? "Your set-up" : `Welcome${firstName.trim() ? `, ${firstName.trim()}` : ""}. Tell us what you're looking for.`}</h1>

        <div className="steps">
          <div className="q">
            <span className="qlabel">Your name, program and class year</span>
            <div className="row">
              <label className="field">
                <span>First name</span>
                <input className="input" value={firstName} onChange={(e) => setFirst(e.target.value)} autoComplete="given-name" autoFocus={!editing} />
              </label>
              <label className="field">
                <span>Last name</span>
                <input className="input" value={lastName} onChange={(e) => setLast(e.target.value)} autoComplete="family-name" />
              </label>
            </div>
            <div className="row">
              <label className="field">
                <span>Program</span>
                <select className="select" value={program} onChange={(e) => setProgram(e.target.value)}>
                  {PROGRAMS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Class year</span>
                <select className="select" value={classYear} onChange={(e) => setYear(e.target.value)}>
                  {YEARS.map((y) => (
                    <option key={y}>{y}</option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="q" role="group" aria-labelledby="q-fn">
            <span className="qlabel" id="q-fn">
              What kind of work do you want?
            </span>
            <small className="muted">
              <b style={{ color: "var(--ink-2)" }}>Pick all that apply.</b> Startups title the same job many ways. Bridge reads every posting into one of these, so you see a role whatever it's called.
            </small>
            <div className="fngrid">
              {FUNCTIONS.map((f) => {
                const on = fns.includes(f.id);
                return (
                  <div key={f.id} className={`fncard${on ? " on" : ""}`}>
                    <button type="button" aria-pressed={on} onClick={() => toggle(fns, setFns, f.id)}>
                      <span className="fnname">
                        <span className={`fnbox${on ? " on" : ""}`} aria-hidden="true">
                          {on && Icon.check()}
                        </span>
                        {f.name}
                      </span>
                      <span className="fndef">{f.definition}</span>
                      <span className="fnex">{f.examples.slice(0, 4).join(" · ")}</span>
                    </button>
                    <button type="button" className="linkbtn small fnmore" onClick={() => setOpenFn(openFn === f.id ? null : f.id)} aria-expanded={openFn === f.id}>
                      {openFn === f.id ? "Less" : "What's not this?"}
                    </button>
                    {openFn === f.id && <span className="small muted">{f.notThis}</span>}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="q" role="group" aria-labelledby="q-type">
            <span className="qlabel" id="q-type">
              What are you looking for now? <span className="muted" style={{ fontWeight: 400 }}>(pick all that apply)</span>
            </span>
            <div className="chips">
              {JOB_TYPES.map((t) => (
                <button type="button" key={t.id} className="chip" aria-pressed={types.includes(t.id)} onClick={() => toggle(types, setTypes, t.id)}>
                  {types.includes(t.id) && Icon.check()}
                  {t.label}
                </button>
              ))}
            </div>
            <small className="muted">Leave blank to see every type.</small>
          </div>

          <div className="q" role="group" aria-labelledby="q-sector">
            <span className="qlabel" id="q-sector">
              Which sectors interest you? <span className="muted" style={{ fontWeight: 400 }}>(optional)</span>
            </span>
            <div className="chips">
              {SECTORS.map((s) => (
                <button type="button" key={s.id} className="chip" aria-pressed={sectors.includes(s.id)} onClick={() => toggle(sectors, setSectors, s.id)}>
                  {sectors.includes(s.id) && Icon.check()}
                  {s.name}
                </button>
              ))}
            </div>
          </div>

          <div className="q" role="group" aria-labelledby="q-visa">
            <span className="qlabel" id="q-visa">
              Do you need visa sponsorship?
            </span>
            <div>
              <div className="seg">
                <button type="button" aria-pressed={visa === true} onClick={() => setVisa(true)}>
                  Yes
                </button>
                <button type="button" aria-pressed={visa === false} onClick={() => setVisa(false)}>
                  No
                </button>
              </div>
            </div>
            <small className="muted">We only show what each posting states, with the sentence it came from. We never guess a company's visa policy.</small>
          </div>

          <div className="q" role="group" aria-labelledby="q-clubs">
            <span className="qlabel" id="q-clubs">
              Which CBS clubs are you in?
            </span>
            <small className="muted">Speakers at your clubs' events become warm ties.</small>
            <input className="input" placeholder="Filter clubs" value={clubQ} onChange={(e) => setClubQ(e.target.value)} aria-label="Filter clubs" style={{ maxWidth: 320 }} />
            <div className="chips">
              {clubList.map((c) => (
                <button type="button" key={c.id} className="chip" aria-pressed={clubs.includes(c.id)} onClick={() => toggle(clubs, setClubs, c.id)}>
                  {clubs.includes(c.id) && Icon.check()}
                  {c.name}
                </button>
              ))}
            </div>
          </div>

          <div className="q">
            <span className="qlabel">Upload your resume</span>
            <small className="muted">Bridge reads where you've worked and writes a short background for your messages. You check everything before it's saved. The file is kept privately so you can reuse it when you join a company's interest list.</small>
            <div className={`drop${parsed ? " has" : ""}`}>
              {parsing ? (
                <b>Reading your resume…</b>
              ) : parsed ? (
                <>
                  <b>
                    {Icon.check()} Read {parsed.file}
                  </b>
                  <span className="small muted">
                    {parsed.method === "ai"
                      ? parsed.employers.length
                        ? `Added ${parsed.employers.length} ${parsed.employers.length === 1 ? "employer" : "employers"} below. Remove any that aren't right.`
                        : "No employers found. Add them below."
                      : "Matched known employer names only. Add the ones you worked at."}
                  </span>
                  <button type="button" className="linkbtn small" onClick={() => fileRef.current?.click()}>
                    Upload a different file
                  </button>
                </>
              ) : user?.resumeName ? (
                <>
                  <b>
                    {Icon.check()} On file: {user.resumeName}
                  </b>
                  <span className="small muted">Used when you join an interest list. Only the Bridge team can open it, and only to share it with a company you chose.</span>
                  <span style={{ display: "flex", gap: 12 }}>
                    <button type="button" className="linkbtn small" onClick={() => fileRef.current?.click()}>
                      Replace it
                    </button>
                    <button
                      type="button"
                      className="linkbtn small"
                      onClick={async () => {
                        await api("/api/profile/resume", { method: "DELETE" });
                        setResumeOnFile(null);
                      }}
                    >
                      Remove it
                    </button>
                  </span>
                </>
              ) : (
                <>
                  <b>PDF or Word, up to 5 MB</b>
                  <span className="small muted">Kept privately for your interest lists. Remove it anytime.</span>
                  <button type="button" className="btn ghost sm" onClick={() => fileRef.current?.click()}>
                    Choose file
                  </button>
                </>
              )}
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) readResume(f);
                  e.target.value = "";
                }}
              />
            </div>
            {parsed?.method === "ai" && parsed.employers.length > 0 && (
              <ul className="small parsed">
                {parsed.employers.map((e, i) => (
                  <li key={i}>
                    <b>{e.name}</b>
                    {e.title ? `, ${e.title}` : ""}
                    {e.kind === "internship" ? " (internship)" : ""}
                    {e.start || e.end ? <span className="muted"> · {[e.start, e.end].filter(Boolean).join("–")}</span> : null}
                  </li>
                ))}
              </ul>
            )}
            {parsed?.method === "rules" && suggestedFromFile(parsed.employers, emps).length > 0 && (
              <div className="found">
                <span>Named in your resume:</span>
                {suggestedFromFile(parsed.employers, emps).map((n) => (
                  <button type="button" key={n} className="chip" onClick={() => addEmp(n)}>
                    + {n}
                  </button>
                ))}
              </div>
            )}
            {showPaste || bg ? (
              <>
                <label className="small" htmlFor="bg" style={{ fontWeight: 600, marginTop: 6 }}>
                  A few lines about you (used in your drafts)
                </label>
                <textarea
                  id="bg"
                  className="textarea"
                  value={bg}
                  onChange={(e) => setBg(e.target.value)}
                  placeholder="Four years at EY-Parthenon in New York, mostly commercial due diligence for software companies."
                />
                {suggested.length > 0 && (
                  <div className="found">
                    <span>Employers named here:</span>
                    {suggested.map((n) => (
                      <button type="button" key={n} className="chip" onClick={() => addEmp(n)}>
                        + {n}
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <button type="button" className="linkbtn small" style={{ alignSelf: "flex-start" }} onClick={() => setShowPaste(true)}>
                Or type a few lines about yourself instead
              </button>
            )}
            <div className="privacy">
              {Icon.shield()}
              <span>Your background is used only to write your messages. Your resume reaches an employer only if you join that company's interest list and agree.</span>
            </div>
          </div>

          <div className="q">
            <span className="qlabel">Where have you worked or interned?</span>
            <EmployerPicker selected={emps} extra={companyNames} onPick={addEmp} />
            {emps.length > 0 && (
              <div className="chips">
                {emps.map((n) => (
                  <button type="button" key={n} className="chip" aria-pressed="true" onClick={() => setEmps(emps.filter((x) => x !== n))} aria-label={`Remove ${n}`}>
                    {n} <span className="x">✕</span>
                  </button>
                ))}
              </div>
            )}
            <label className="check" style={{ marginTop: 4 }}>
              <input type="checkbox" checked={peerOptIn} onChange={(e) => setPeer(e.target.checked)} />
              <span>
                Let other CBS students see where I've worked or interned, so they can ask me about it.{" "}
                <span className="muted">Shows your name and these employers to signed-in CBS students only. On by default; uncheck to stay private.</span>
              </span>
            </label>
          </div>

          {tried && missing.length > 0 && <div className="callout crit">Add {missing.join(", ")} to continue.</div>}
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <button className="btn accent" type="submit" disabled={saving}>
              {saving ? "Saving…" : editing ? "Save set-up" : "Show me my way in"}
            </button>
            {!editing && <span className="small muted">You can change any of this later.</span>}
          </div>
        </div>
      </form>
    </div>
  );
}

const suggestedFromFile = (found: { name: string }[], have: string[]) => found.map((f) => f.name).filter((n) => !have.some((e) => employerKey(e) === employerKey(n)));

function EmployerPicker({ selected, extra, onPick }: { selected: string[]; extra: string[]; onPick: (name: string) => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [hl, setHl] = useState(0);
  const ql = q.trim().toLowerCase();
  const all = useMemo(() => {
    const seen = new Set<string>();
    return [...EMPLOYERS.map((e) => ({ name: e.name, also: e.aliases })), ...extra.map((n) => ({ name: n, also: [] as string[] }))].filter((e) => {
      const k = employerKey(e.name);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [extra]);
  const opts = ql
    ? all.filter((e) => !selected.some((s) => employerKey(s) === employerKey(e.name)) && (e.name.toLowerCase().includes(ql) || e.also.some((a) => a.toLowerCase().includes(ql)))).slice(0, 8)
    : [];
  const exact = opts.some((e) => e.name.toLowerCase() === ql || e.also.some((a) => a.toLowerCase() === ql));
  const choose = (i: number) => {
    if (i < opts.length) onPick(opts[i].name);
    else if (q.trim()) onPick(q.trim());
    setQ("");
    setHl(0);
  };
  return (
    <div className="combo">
      <input
        className="input"
        value={q}
        placeholder="Start typing: EY-Parthenon, Goldman, Databricks…"
        aria-label="Add a past employer"
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setHl(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setHl((h) => Math.min(h + 1, opts.length));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHl((h) => Math.max(h - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            if (q.trim()) choose(hl);
          }
        }}
      />
      {open && ql && (
        <div className="opts" role="listbox">
          {opts.map((e, i) => (
            <button type="button" key={e.name} className={i === hl ? "hl" : ""} onMouseDown={(ev) => ev.preventDefault()} onClick={() => choose(i)} role="option" aria-selected={i === hl}>
              {e.name}
              {e.also.length > 0 && <span className="small muted"> · also {e.also.slice(0, 2).join(", ")}</span>}
            </button>
          ))}
          {!exact && (
            <button type="button" className={hl === opts.length ? "hl" : ""} onMouseDown={(ev) => ev.preventDefault()} onClick={() => choose(opts.length)}>
              Add "{q.trim()}"
            </button>
          )}
        </div>
      )}
    </div>
  );
}
