import { useSearchParams } from "react-router-dom";
import type { PersonCardData } from "../lib/compute";
import { cbsLabel, displayTitle, fmtDate, isAwayFromNyc } from "../lib/compute";
import { useBridge } from "../lib/store";
import { Avatar, ExtLink, Icon, TiePill, tieClass } from "./ui";

/** A suggestion, not a count: shown when a contact passes the CMC's weekly threshold. */
export function BusyTag() {
  return (
    <span className="pill warm" title="Many CBS students reached out this week. Consider the interest list.">
      Busy this week
    </span>
  );
}

export function cbsLine(d: Pick<PersonCardData, "person" | "position">) {
  if (d.position.kind === "peer") return "Current CBS student";
  if (d.position.kind === "speaker") return "Spoke at a CBS event";
  return cbsLabel(d.person);
}

/** Requirement 5: name, title, CBS affiliation, why they relate to me, LinkedIn link, source and date. */
export default function PersonCard({ data }: { data: PersonCardData }) {
  const { myInteractions } = useBridge();
  const [params, setParams] = useSearchParams();
  const { person, position, tie, busy } = data;
  const first = person.name.split(" ")[0];
  const mine = myInteractions.filter((i) => i.personId === person.id).sort((a, b) => b.date.localeCompare(a.date));
  const open = () => {
    const next = new URLSearchParams(params);
    next.set("person", person.id);
    setParams(next);
  };
  const away = isAwayFromNyc(person);

  return (
    <article className={`card person${away ? " away" : ""}`}>
      <Avatar name={person.name} tone={tieClass(tie)} />
      <div style={{ minWidth: 0 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button className="linkbtn nm" style={{ color: "var(--ink)", textDecoration: "none" }} onClick={open}>
            {person.name}
          </button>
          <TiePill tie={tie} />
          {busy && <BusyTag />}
        </div>
        <div className="ttl">{displayTitle(person, position)}</div>
        <div className="small muted">
          {cbsLine(data)}
          {away ? ` · Based in ${person.location}` : ""}
        </div>
        <ul className="why" aria-label={`Why ${first} relates to you`}>
          {tie.reasons
            .filter((r) => r.kind !== "cbs")
            .slice(0, 3)
            .map((r, i) => (
              <li key={i}>{r.text}</li>
            ))}
        </ul>
        {mine.length > 0 && (
          <div className="small" style={{ marginTop: 6, color: "var(--good)", fontWeight: 600 }}>
            {Icon.check()} You: {mine[0].type.toLowerCase()} {fmtDate(mine[0].date, { month: "short", day: "numeric" })}
          </div>
        )}
        <div className="cardsrc">
          {position.sourceUrl ? <ExtLink href={position.sourceUrl}>{person.source.startsWith("LinkedIn") ? "LinkedIn" : "Source"}</ExtLink> : "Source"} · verified{" "}
          {fmtDate(position.lastVerified, { month: "short", day: "numeric" })}
        </div>
      </div>
      <div className="side">
        <div style={{ display: "flex", gap: 6 }}>
          {person.linkedinUrl && (
            <ExtLink className="btn ghost sm" href={person.linkedinUrl}>
              {Icon.linkedin()}
              <span className="sr">{person.name} on LinkedIn</span>
            </ExtLink>
          )}
          <button className="btn sm" onClick={open}>
            {mine.length ? "Open" : "Draft message"}
          </button>
        </div>
      </div>
    </article>
  );
}
