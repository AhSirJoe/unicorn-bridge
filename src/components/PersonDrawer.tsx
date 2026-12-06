import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { fnShort } from "../data/helpers";
import { useBridge, useToast } from "../lib/store";
import { REMOVE_URL, addBusinessDaysISO, cbsLabel, cbsLine, displayTitle, fmtDate, isAwayFromNyc, isVerifiedCbs, liveRoles, tieFor } from "../lib/compute";
import { DRAFT_VARIANTS, LINKEDIN_LIMIT, draftLinkedInNote, draftMessage } from "../lib/draft";
import type { InteractionType } from "../data/types";
import { Avatar, Drawer, ExtLink, Source, TiePill } from "./ui";
import { tieClass } from "../lib/compute";
import { Icon } from "./icons";
import { BusyTag } from "./PersonCard";
import InterestDialog from "./InterestDialog";

/** Screen 2B: person drawer and message drafter. Opened from anywhere with ?person=<id>. */
export default function PersonDrawer({ personId }: { personId: string }) {
  const { db, user, profile, logInteraction, updateInteraction, myInteractions, myInterest, recordEvent } = useBridge();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const person = db.people.find((p) => p.id === personId);
  const position = person ? db.positions.find((x) => x.personId === person.id) : undefined;
  const company = position ? db.companies.find((c) => c.id === position.companyId) : undefined;

  const close = () => {
    const next = new URLSearchParams(params);
    next.delete("person");
    setParams(next);
  };

  const tie = useMemo(() => (person && position ? tieFor(person, position, profile, db.affiliations) : null), [person, position, profile, db.affiliations]);
  // Open roles at this company, the student's functions first, so outreach can name a real posting.
  const roles = useMemo(() => {
    const mine = (r: { functionId: string | null }) => Number(!!r.functionId && !!profile?.targetFunctions.includes(r.functionId));
    return company ? [...liveRoles(company.id, db.roles)].sort((a, b) => mine(b) - mine(a)) : [];
  }, [company, db.roles, profile]);
  const hasRole = roles.length > 0;
  const [variant, setVariant] = useState(0);
  const [roleId, setRoleId] = useState<string | null>(null);
  const [allRoles, setAllRoles] = useState(false);
  useEffect(() => {
    setRoleId(null);
    setAllRoles(false);
  }, [personId]);
  const [format, setFormat] = useState<"linkedin" | "email">("linkedin");
  const generated = useMemo(() => {
    if (!person || !position || !company || !tie || !user || !profile) return "";
    const input = { user, profile, person, position, title: displayTitle(person, position), company, tie, roles, variant, roleId: variant === 1 ? (roleId ?? roles[0]?.id ?? null) : null };
    return format === "linkedin" ? draftLinkedInNote(input) : draftMessage(input);
  }, [person, position, company, tie, user, profile, roles, variant, format, roleId]);
  const [text, setText] = useState(generated);
  useEffect(() => {
    setText(generated);
  }, [generated]);
  const [justSent, setJustSent] = useState<string | null>(null);
  const [followUp, setFollowUp] = useState(addBusinessDaysISO(5));
  const [joining, setJoining] = useState(false);
  useEffect(() => {
    if (person && company) recordEvent("draft_opened", person.id, company.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personId]);

  if (!person || !position || !company || !tie) {
    return (
      <Drawer onClose={close} header={<h2>Person not found</h2>}>
        <p className="muted">This person may have asked to be removed from Bridge.</p>
      </Drawer>
    );
  }

  const first = person.name.split(" ")[0];
  const busy = db.busy.has(person.id);
  const mine = myInteractions.filter((i) => i.personId === person.id).sort((a, b) => b.date.localeCompare(a.date));
  // One "Mark as sent" per person per day, so a double click can't inflate the outreach counts.
  const sentToday = mine.some((i) => i.type === "Message sent" && new Date(i.date).toDateString() === new Date().toDateString());
  const joined = myInterest(company.id);
  const peer = position.kind === "peer";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      recordEvent("draft_copied", person.id, company.id);
      toast("Message copied. Paste it into your email or LinkedIn.");
    } catch {
      toast("Select the text and press Cmd or Ctrl + C to copy.");
    }
  };
  const markSent = () => {
    const due = addBusinessDaysISO(5);
    const id = logInteraction({ personId: person.id, companyId: company.id, type: "Message sent", via: "Mark as sent button", followUpDue: due, note: variant === 1 ? `Asked about: ${(roles.find((r) => r.id === (roleId ?? roles[0]?.id))?.titleAsPosted ?? "a role").trim()}` : `${DRAFT_VARIANTS[variant]} message` });
    setFollowUp(due);
    setJustSent(id);
    toast(`Logged. ${company.name} is now in your pipeline.`);
  };
  const quickLog = (type: InteractionType) => {
    logInteraction({ personId: person.id, companyId: company.id, type, via: "Logged manually" });
    toast(`${type} logged for ${first}`);
  };

  return (
    <>
      <Drawer
        onClose={close}
        header={
          <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
            <Avatar name={person.name} tone={peer ? "peer" : tieClass(tie)} />
            <div style={{ minWidth: 0 }}>
              <h2>{person.name}</h2>
              <div style={{ color: "var(--ink-2)" }}>
                {displayTitle(person, position)},{" "}
                <Link to={`/companies/${company.id}`} onClick={close}>
                  {company.name}
                </Link>
              </div>
              <div className="small muted" style={{ marginTop: 2 }}>
                {peer ? "Current CBS student (classmate)" : position.kind === "speaker" ? cbsLine({ person, position }) : isVerifiedCbs(person) ? cbsLabel(person) : "Listed on LinkedIn as CBS-affiliated"}
                {person.location && isAwayFromNyc(person) ? ` · Based in ${person.location}` : ""}
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8, flexWrap: "wrap" }}>
                {peer ? <span className="pill peer">Classmate</span> : <TiePill tie={tie} />}
                {busy && <BusyTag />}
              </div>
            </div>
          </div>
        }
        footer={
          <>
            <button className="btn ghost" onClick={copy}>
              {Icon.copy()} Copy
            </button>
            {person.linkedinUrl && (
              <ExtLink className="btn ghost" href={person.linkedinUrl} onClick={() => recordEvent("linkedin_opened", person.id, company.id)}>
                {Icon.linkedin()} Open LinkedIn
              </ExtLink>
            )}
            <span style={{ flex: 1 }} />
            <button className="btn accent" onClick={markSent} disabled={sentToday} title={sentToday ? "Already logged today. Log a reply, chat or follow-up below." : undefined}>
              {sentToday ? <>{Icon.check()} Sent today</> : <>{Icon.send()} Mark as sent</>}
            </button>
          </>
        }
      >
        <div>
          <div className="sec-title">Why {first} relates to you</div>
          <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4, fontSize: 14 }}>
            {peer && <li>A CBS classmate, so this is the easiest first ask</li>}
            {tie.reasons.map((r, i) => (
              <li key={i}>{r.text}</li>
            ))}
          </ul>
        </div>

        {busy && (
          <div className="callout warn">
            <b>Many CBS students reached out to {first} this week.</b>
            <div style={{ marginTop: 6 }}>
              The interest list may be a better route this week.{" "}
              {joined ? (
                <span>You're already on it.</span>
              ) : (
                <button className="linkbtn" onClick={() => setJoining(true)}>
                  Join the {company.name} interest list
                </button>
              )}
            </div>
          </div>
        )}

        {justSent && (
          <div className="callout blue" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <b>
              {Icon.check()} Marked as sent today. {company.name} is in your pipeline as "Reached out".
            </b>
            <div className="row" style={{ alignItems: "center" }}>
              <label className="small" htmlFor="fu" style={{ fontWeight: 600 }}>
                Follow-up reminder set for
              </label>
              <input
                id="fu"
                type="date"
                className="input"
                style={{ width: "auto" }}
                value={followUp}
                onChange={(e) => {
                  setFollowUp(e.target.value);
                  updateInteraction(justSent, { followUpDue: e.target.value || null });
                }}
              />
              <span className="small muted">5 business days. Change it if you like.</span>
              <button className="linkbtn small" onClick={() => setJustSent(null)}>
                Done
              </button>
            </div>
          </div>
        )}

        {roles.length > 0 && (
          <div className="droles">
            <div className="sec-title" style={{ margin: 0 }}>
              Open roles at {company.name} · {roles.length}
            </div>
            {(allRoles ? roles : roles.slice(0, 4)).map((r) => {
              const mineFn = !!r.functionId && !!profile?.targetFunctions.includes(r.functionId);
              const picked = variant === 1 && (roleId ?? roles[0]?.id) === r.id;
              return (
                <div key={r.id} className={`drole${picked ? " on" : ""}`}>
                  <div style={{ minWidth: 0 }}>
                    <a href={r.postingUrl} target="_blank" rel="noreferrer" className="drole-t">
                      {r.titleAsPosted.trim()}
                    </a>
                    <div className="small muted">
                      {[r.functionId ? fnShort(r.functionId) : "", mineFn ? "your function" : "", r.payStated ? r.payStated.split("•")[0].trim() : "Pay not stated"].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  <button
                    className={`btn sm ${picked ? "accent" : "ghost"}`}
                    onClick={() => {
                      setVariant(1);
                      setRoleId(r.id);
                    }}
                  >
                    {picked ? "Asking about this" : "Ask about this role"}
                  </button>
                </div>
              );
            })}
            {roles.length > 4 && (
              <button className="linkbtn small" style={{ alignSelf: "flex-start" }} onClick={() => setAllRoles((v) => !v)}>
                {allRoles ? "Show fewer" : `Show all ${roles.length} roles`}
              </button>
            )}
          </div>
        )}

        <div className="draftbox">
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
            <div className="sec-title" style={{ margin: 0 }}>
              Draft message
            </div>
            <div className="variants" role="group" aria-label="Message angle">
              {DRAFT_VARIANTS.map((v, i) =>
                i === 1 && !hasRole ? null : (
                  <button key={v} className="chip" aria-pressed={variant === i} onClick={() => setVariant(i)}>
                    {v}
                  </button>
                )
              )}
            </div>
          </div>
          {variant === 1 && roles.length > 0 && (
            <label className="field" style={{ gap: 4 }}>
              <span className="small" style={{ fontWeight: 600 }}>
                Which role?
              </span>
              <select className="select" value={roleId ?? roles[0].id} onChange={(e) => setRoleId(e.target.value)}>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.titleAsPosted.trim()}
                    {r.functionId && profile?.targetFunctions.includes(r.functionId) ? " (your function)" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="seg fmt" role="group" aria-label="Where you'll send it">
            <button type="button" aria-pressed={format === "linkedin"} onClick={() => setFormat("linkedin")}>
              LinkedIn note
            </button>
            <button type="button" aria-pressed={format === "email"} onClick={() => setFormat("email")}>
              Email or InMail
            </button>
          </div>
          <textarea
            className={`textarea${format === "linkedin" ? " short" : ""}`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label={`Message to ${person.name}`}
          />
          {format === "linkedin" && (
            <div className={`counter${text.length > LINKEDIN_LIMIT ? " over" : ""}`}>
              {text.length} / {LINKEDIN_LIMIT} characters{text.length > LINKEDIN_LIMIT ? " · LinkedIn will cut this off" : " · fits a connection request"}
            </div>
          )}
          <div className="small muted">
            {format === "linkedin" ? "Paste it into “Add a note” when you connect. " : ""}Pre-filled from your set-up, {first}'s CBS tie and {company.name}'s public facts. Edit it, copy it, and send it yourself. Bridge never sends anything.
            {text !== generated && (
              <>
                {" "}
                <button className="linkbtn" onClick={() => setText(generated)}>
                  Reset draft
                </button>
              </>
            )}
          </div>
        </div>

        <div>
          <div className="sec-title">Your outreach to {first}</div>
          {mine.length ? (
            <div className="history" style={{ marginBottom: 12 }}>
              {mine.map((i) => (
                <div className="h" key={i.id}>
                  <time>{fmtDate(i.date, { month: "short", day: "numeric" })}</time>
                  <b>{i.type}</b>
                  {i.followUpDue && <span className="muted"> · follow up {fmtDate(i.followUpDue, { month: "short", day: "numeric" })}</span>}
                </div>
              ))}
            </div>
          ) : (
            <p className="small muted" style={{ marginBottom: 10 }}>
              Nothing logged yet. "Mark as sent" logs your first message.
            </p>
          )}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button className="btn ghost sm" onClick={() => quickLog("Reply")}>
              + {first} replied
            </button>
            <button className="btn ghost sm" onClick={() => quickLog("Coffee chat")}>
              + Had a coffee chat
            </button>
            <button className="btn ghost sm" onClick={() => quickLog("Follow-up")}>
              + I followed up
            </button>
          </div>
        </div>

        <div className="small muted" style={{ borderTop: "1px solid var(--line)", paddingTop: 14, display: "flex", flexDirection: "column", gap: 4 }}>
          <Source href={position.sourceUrl || person.sourceUrl} verified={position.lastVerified} label={person.source || "Source"} />
          <span>
            Public professional information only ·{" "}
            <a href={REMOVE_URL} style={{ color: "var(--muted)" }}>
              Is this you? Ask to be removed
            </a>
          </span>
        </div>
      </Drawer>
      {joining && <InterestDialog companyId={company.id} onClose={() => setJoining(false)} />}
    </>
  );
}
