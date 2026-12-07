/*
 * Computed values. Nothing here uses AI and nothing ranks students or scores companies.
 *  - Role status: Live until a role misses a scheduled refresh (the CMC's interval plus 3 days, at least 14 days), then Unverified.
 *    Closed roles never reach the app.
 *  - Momentum: months since the last round and the valuation step-up (post-money ÷ the prior round's post-money). Facts only.
 *  - Tie strength (orders people cards for one student, never shown to anyone else). Full definitions: docs/METRICS.md.
 *      Things in common (0–4): a CBS person (alum, student or staff), spoke at a CBS or club event,
 *      a shared past employer, works in a function you target.
 *      Strong: a CBS person with 2 or more (being CBS plus one more). Warm: a CBS person with nothing else, or a speaker
 *      who isn't CBS but spoke at a club you're in, shares your employer or works in your function.
 *      Light: a speaker whose only link is a talk at another CBS event. Within a level: more in common first, then CBS people
 *      before speakers, then shared club, employer, function; contacts not tagged busy first.
 *  - Who appears was decided by the data (show_on_card), not here.
 */
import type { Affiliation, Company, Peer, Person, Position, Profile, Role, VisaStated } from "../data/types";
import type { Db } from "./store";
import { CLUBS, clubShort, employerDisplay, employerKey, fnName } from "../data/helpers";

export const DAY = 86_400_000;
/** The public opt-out page. It runs outside Columbia sign-in, so anyone listed can reach it. */
export const REMOVE_URL = "https://unicorn-bridge-remove.ahsirjoe.workers.dev/";
/** Days before a role counts as Unverified. Follows the CMC's refresh interval, so a monthly refresh doesn't hide roles mid-month. */
export let UNVERIFIED_AFTER_DAYS = 14;
export const setRefreshInterval = (days: number | null | undefined) => {
  UNVERIFIED_AFTER_DAYS = Math.max(14, (Number(days) || 0) + 3);
};

export const daysSince = (iso: string, now = new Date()) =>
  Math.floor((now.getTime() - new Date(iso.length === 10 ? iso + "T12:00:00" : iso).getTime()) / DAY);

/* ---------- Roles ---------- */
export type RoleStatus = "Live" | "Unverified";
export const roleStatus = (r: Role, now = new Date()): RoleStatus => (daysSince(r.lastVerified, now) <= UNVERIFIED_AFTER_DAYS ? "Live" : "Unverified");
export const rolesAt = (companyId: string, roles: Role[]) => roles.filter((r) => r.companyId === companyId);
export const liveRoles = (companyId: string, roles: Role[]) => rolesAt(companyId, roles).filter((r) => roleStatus(r) === "Live");
export const jobTypes = (companyId: string, roles: Role[]) => [...new Set(liveRoles(companyId, roles).map((r) => r.jobType))];
export function visaRollup(companyId: string, roles: Role[]): VisaStated {
  const live = liveRoles(companyId, roles);
  if (live.some((r) => r.visaStated === "Yes")) return "Yes";
  if (live.some((r) => r.visaStated === "No")) return "No";
  return "Not stated";
}
export const functionsHired = (companyId: string, roles: Role[]) => {
  const counts = new Map<string, number>();
  for (const r of liveRoles(companyId, roles)) if (r.functionId) counts.set(r.functionId, (counts.get(r.functionId) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([f]) => f);
};
export const postedWithin = (r: Role, days: number, now = new Date()) => daysSince(r.postedDate ?? r.firstSeen, now) <= days;
export const newRoles30d = (companyId: string, roles: Role[]) => rolesAt(companyId, roles).filter((r) => postedWithin(r, 30)).length;

/* ---------- Funding and momentum (facts only) ---------- */
export const FUNDING_BANDS = [
  { id: "100", label: "$100M+ raised", min: 100 },
  { id: "500", label: "$500M+ raised", min: 500 },
  { id: "1000", label: "$1B+ raised", min: 1000 },
] as const;

/** "2026-10" → Oct 2026; "2026-Q1" → Q1 2026. */
export function roundDateLabel(d: string | null) {
  if (!d) return "";
  if (/^\d{4}$/.test(d)) return d;
  const q = d.match(/^(\d{4})-Q([1-4])$/);
  if (q) return `Q${q[2]} ${q[1]}`;
  const m = d.match(/^(\d{4})-(\d{2})/);
  if (!m) return d;
  return new Date(Number(m[1]), Number(m[2]) - 1, 15).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}
/** Midpoint date of a round date, for sorting and month math. */
export function roundDateValue(d: string | null): Date | null {
  if (!d) return null;
  const q = d.match(/^(\d{4})-Q([1-4])$/);
  if (q) return new Date(Number(q[1]), (Number(q[2]) - 1) * 3 + 1, 15);
  const m = d.match(/^(\d{4})-(\d{2})/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, 15) : null;
}
export function monthsSinceRound(c: Company, now = new Date()): number | null {
  const d = roundDateValue(c.lastRoundDate);
  if (!d) return null;
  return Math.max(0, (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth()));
}
/** The last month a round date covers: "2026-Q1" → "2026-03", "2024" → "2024-12", "2026-02-10" → "2026-02". */
function lastMonthOf(d: string | null | undefined): string | null {
  if (!d) return null;
  const q = d.match(/^(\d{4})-Q([1-4])$/);
  if (q) return `${q[1]}-${String(Number(q[2]) * 3).padStart(2, "0")}`;
  if (/^\d{4}$/.test(d)) return `${d}-12`;
  return /^\d{4}-\d{2}/.test(d) ? d.slice(0, 7) : null;
}
/**
 * Valuation step-up: the post-money valuation at the latest round ÷ the post-money valuation at the round before it.
 * Only when both are reported (not estimates). A valuation dated after the last round (a tender or secondary sale)
 * is not a round price, so it gets no step-up.
 */
export function valuationChange(c: Company) {
  if (!c.valuationB || !c.priorValuationB || c.valuationEstimate) return null;
  const val = lastMonthOf(c.valuationDate), round = lastMonthOf(c.lastRoundDate), prior = lastMonthOf(c.priorValuationDate);
  if (val && round && val > round) return null;
  if (val && prior && prior >= val) return null;
  return { from: c.priorValuationB, to: c.valuationB, since: c.priorValuationDate, ratio: c.valuationB / c.priorValuationB };
}

/* ---------- People ---------- */
export interface CardPerson {
  person: Person;
  position: Position;
}
export function peopleAt(companyId: string, db: Pick<Db, "people" | "positions">, kinds: Position["kind"][] = ["cbs", "speaker"]): CardPerson[] {
  const out: CardPerson[] = [];
  for (const position of db.positions) {
    if (position.companyId !== companyId || !kinds.includes(position.kind)) continue;
    const person = db.people.find((p) => p.id === position.personId);
    if (person) out.push({ person, position });
  }
  return out;
}
export const affsOf = (personId: string, affs: Affiliation[]) => affs.filter((a) => a.personId === personId);

/** People with a CBS tie here (CBS-affiliated or CBS speakers). The same count for every student. */
export const cbsTieCount = (companyId: string, db: Pick<Db, "people" | "positions">) => peopleAt(companyId, db).length;
/** "3 CBS people · 1 speaker": alumni and event speakers counted apart, matching the tiles on the company page. */
export function cbsCountLabel(companyId: string, db: Pick<Db, "people" | "positions">): string {
  const cbs = peopleAt(companyId, db, ["cbs"]).length;
  const spk = peopleAt(companyId, db, ["speaker"]).length;
  const parts = [cbs ? `${cbs} CBS ${cbs === 1 ? "person" : "people"}` : "", spk ? `${spk} ${cbs ? "" : "CBS "}${spk === 1 ? "speaker" : "speakers"}` : ""].filter(Boolean);
  return parts.join(" · ") || "0 CBS people";
}

const PROGRAM_SHORT: [RegExp, string][] = [
  [/exchange/i, "exchange"], // before "executive mba": an LBS EMBA on a CBS exchange term is not a CBS EMBA
  [/jd\/mba/i, "JD/MBA"],
  [/executive mba/i, "EMBA"],
  [/current student/i, "MBA"],
  [/mba/i, "MBA"],
];
/** "CBS MBA '26" when the program and class year were checked, otherwise just "CBS". */
export function cbsLabel(p: Person): string {
  if (p.cbsProgram && /^columbia\b/i.test(p.cbsProgram)) return p.cbsProgram.replace(/^Columbia MS Business Analytics$/i, "Columbia MSBA");
  if (!p.cbsProgram || !p.cbsClassYear) return "CBS";
  const prog = PROGRAM_SHORT.find(([re]) => re.test(p.cbsProgram!))?.[1];
  return prog ? `CBS ${prog} '${p.cbsClassYear.slice(-2)}` : "CBS";
}
export const isVerifiedCbs = (p: Person) => !!(p.cbsProgram && p.cbsClassYear);
/** The role part of a public title (cleaned on the server); "Team member" when the profile gives none. */
export const displayTitle = (p: Person, pos: Position) => p.currentTitle || pos.title || p.headline || "Team member";
export const isAwayFromNyc = (p: Person) => !!p.location && !/new york|nyc|brooklyn/i.test(p.location);

/** Classmates who opted in and worked or interned at this company. */
export function peersAt(company: Company, peers: Peer[]): Peer[] {
  const k = employerKey(company.name);
  return peers.filter((p) => p.employers.some((e) => employerKey(e) === k));
}

/* ---------- Tie strength ---------- */
export type TieKind = "club" | "employer" | "function" | "cbs" | "speaker";
export interface TieReason {
  kind: TieKind;
  text: string;
}
export interface Tie {
  /** 2 = CBS person (alum, student or staff on LinkedIn's CBS filter), 1 = CBS event speaker, 0 = neither. */
  cbsLink: 0 | 1 | 2;
  /** How many things count: CBS person, spoke at a CBS or club event, shared employer, your target function (0–4). */
  sharedGround: number;
  /** The level as a number: 3 Strong, 2 Warm, 1 Light, 0 none (not shown). */
  strength: number;
  label: "Strong" | "Warm" | "Light" | "None";
  reasons: TieReason[];
  primary: TieKind | null;
  sharedEmployers: string[];
  sharedClubs: Affiliation[];
  sameFunction: boolean;
  events: Affiliation[];
}
const KIND_ORDER: TieKind[] = ["club", "employer", "function", "cbs", "speaker"];
export const monthYear = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso.length === 7 ? iso + "-15T12:00:00" : iso.length === 10 ? iso + "T12:00:00" : iso);
  return d.toLocaleDateString("en-US", { month: "short", year: "numeric" });
};

/** An event later than this month (YYYY-MM or a full date): speakers are "speaking at", not "spoke at". */
/** Events a company holds to hire from CBS (info sessions, HQ visits). A talk or panel is not recruiting. */
export const isRecruitingEvent = (type: string) => /^(info session|hq visit|coffee chat|recruiting)/i.test(type.trim());
export const isUpcoming = (date: string | null | undefined) => {
  if (!date) return false;
  // A full date (YYYY-MM-DD) is upcoming until the day itself; a month (YYYY-MM) until that month starts.
  return date.length >= 10 ? date.slice(0, 10) > todayISO() : date.slice(0, 7) > todayISO().slice(0, 7);
};

export function tieFor(person: Person, position: Position, profile: Profile | null, affiliations: Affiliation[]): Tie {
  const events = affsOf(person.id, affiliations);
  const cbsLink: 0 | 1 | 2 = position.kind === "cbs" ? 2 : position.kind === "speaker" || events.length ? 1 : 0;
  const mine = new Set((profile?.pastEmployers ?? []).map(employerKey));
  const sharedEmployers = person.pastEmployers.filter((e) => mine.has(employerKey(e))).map(employerDisplay);
  const sharedClubs = events.filter((a) => a.club && profile?.clubs.includes(a.club));
  const sameFunction = !!(profile && person.functionId && profile.targetFunctions.includes(person.functionId));
  // Being a CBS person counts, and so does speaking at any CBS or club event: an alum who came to campus is 2.
  const sharedGround = (position.kind === "cbs" ? 1 : 0) + (events.length ? 1 : 0) + (sharedEmployers.length ? 1 : 0) + (sameFunction ? 1 : 0);
  // Strong ties are always CBS people: being CBS plus at least one more thing. A speaker who isn't CBS is at most Warm
  // (a talk at a club you're in, a shared employer or your function); a talk elsewhere alone is Light.
  const strength = !cbsLink ? 0 : cbsLink === 2 ? (sharedGround >= 2 ? 3 : 2) : sharedClubs.length || sharedEmployers.length || sameFunction ? 2 : 1;
  const label = strength === 3 ? "Strong" : strength === 2 ? "Warm" : strength === 1 ? "Light" : "None";

  const reasons: TieReason[] = [];
  for (const a of sharedClubs) reasons.push({ kind: "club", text: `${isUpcoming(a.eventDate) ? "Speaking at" : "Spoke at"} the ${clubShort(a.club!)}, which you're in${a.eventDate ? ` (${monthYear(a.eventDate)})` : ""}` });
  if (sharedEmployers.length) reasons.push({ kind: "employer", text: `You both worked at ${sharedEmployers.join(" and ")}` });
  if (sameFunction) reasons.push({ kind: "function", text: `Works in ${fnName(person.functionId!)}, a function you're targeting` });
  if (position.kind === "cbs") reasons.push({ kind: "cbs", text: isVerifiedCbs(person) ? `${cbsLabel(person)}` : "Listed on LinkedIn as CBS-affiliated" });
  for (const a of events.filter((x) => !sharedClubs.includes(x)))
    {
      // "Spoke at a Tech Club event: …" for clubs; campus events read as their own name ("Spoke at CBS AlleyCon 2026").
      const when = a.eventDate ? ` (${monthYear(a.eventDate)})` : "";
      const isClub = !!a.club && CLUBS.some((c) => c.id === a.club);
      const name = a.eventName ? (/info session|visit|panel|talk|dinner|trek/i.test(a.eventName) && !/^the /i.test(a.eventName) ? `the ${a.eventName}` : a.eventName) : "a CBS event";
      const verb = isUpcoming(a.eventDate) ? "Speaking at" : "Spoke at";
      reasons.push({ kind: "speaker", text: isClub ? `${verb} ${/^[aeiou]/i.test(clubShort(a.club!)) ? "an" : "a"} ${clubShort(a.club!)} event: ${a.eventName}${when}` : `${verb} ${name}${when}` });
    }
  const primary = KIND_ORDER.find((k) => reasons.some((r) => r.kind === k)) ?? null;
  return { cbsLink, sharedGround, strength, label, reasons, primary, sharedEmployers, sharedClubs, sameFunction, events };
}

export const TIE_RULE = {
  summary: "Everyone here has a CBS link. Four things count: being a CBS person, having spoken at a CBS or club event, a past employer you share, and working in a function you're targeting.",
  levels: [
    { label: "Strong", example: "a CBS person plus one more thing, e.g. a CBS alum in your function, or one who spoke on campus" },
    { label: "Warm", example: "a CBS person with nothing else yet, or a speaker who isn't CBS but spoke at your club, shares your employer or works in your function" },
    { label: "Light", example: "a speaker at another CBS event, nothing else yet" },
  ],
  order: "People are ordered by how strong the tie is for you.",
  sources: "CBS affiliation comes from LinkedIn's CBS school filter; class years are shown where we checked them. Speaker ties come from CBS event listings. Anyone listed can ask to be removed.",
} as const;

export interface PersonCardData {
  person: Person;
  position: Position;
  tie: Tie;
  busy: boolean;
}

/** People cards for one company, ordered by tie strength for this student. */
export function peopleCards(companyId: string, profile: Profile | null, db: Db): PersonCardData[] {
  return peopleAt(companyId, db)
    .map(({ person, position }) => ({ person, position, tie: tieFor(person, position, profile, db.affiliations), busy: db.busy.has(person.id) }))
    .filter((x) => x.tie.strength > 0)
    .sort(
      (a, b) =>
        b.tie.strength - a.tie.strength ||
        b.tie.sharedGround - a.tie.sharedGround ||
        b.tie.cbsLink - a.tie.cbsLink ||
        KIND_ORDER.indexOf(a.tie.primary ?? "speaker") - KIND_ORDER.indexOf(b.tie.primary ?? "speaker") ||
        Number(a.busy) - Number(b.busy) ||
        Number(isAwayFromNyc(a.person)) - Number(isAwayFromNyc(b.person)) ||
        Number(isVerifiedCbs(b.person)) - Number(isVerifiedCbs(a.person)) ||
        a.person.name.localeCompare(b.person.name)
    );
}

export function tieCountsByType(cards: PersonCardData[], peers: number) {
  return {
    cbs: cards.filter((c) => c.position.kind === "cbs").length,
    yourFunction: cards.filter((c) => c.tie.sameFunction).length,
    speakers: cards.filter((c) => c.tie.events.length).length,
    peers,
  };
}

/* ---------- The pattern line (facts only; the student draws the conclusion) ---------- */
export interface Pattern {
  text: string;
  detail: string | null;
}
export function companyPattern(companyId: string, db: Db): Pattern | null {
  const cbs = peopleAt(companyId, db, ["cbs"]);
  if (cbs.length < 2) return null;
  const byFn = new Map<string, CardPerson[]>();
  for (const x of cbs) if (x.person.functionId && x.person.functionId !== "other") byFn.set(x.person.functionId, [...(byFn.get(x.person.functionId) ?? []), x]);
  const [fn, group] = [...byFn.entries()].sort((a, b) => b[1].length - a[1].length)[0] ?? [];
  if (!fn || !group || group.length < 2) return null;
  const text = `${group.length} of the ${cbs.length} CBS people here work in ${fnName(fn)}`;
  // Months from graduation (May of the class year) to joining, where both are known.
  const gaps = group
    .map(({ person }) => {
      if (!person.startMonth || !person.cbsClassYear) return null;
      const [y, m] = person.startMonth.split("-").map(Number);
      const months = (y - Number(person.cbsClassYear)) * 12 + (m - 5);
      return months >= 0 && months <= 12 ? months : null;
    })
    .filter((x): x is number => x !== null);
  const titles = [...new Set(group.map((g) => g.person.currentTitle).filter(Boolean))] as string[];
  let detail: string | null = null;
  if (gaps.length >= 2) detail = `${gaps.length} joined ${Math.min(...gaps)}–${Math.max(...gaps)} months after graduating${titles.length ? ` (${titles.slice(0, 2).join("; ")})` : ""}`;
  else if (titles.length) detail = titles.slice(0, 3).join("; ");
  return { text, detail };
}

/* ---------- Formatting helpers ---------- */
export const money = (m: number) => (m >= 1000 ? `$${(m / 1000).toFixed(m % 1000 === 0 ? 0 : 1)}B` : `$${Math.round(m)}M`);
export const billions = (b: number) =>
  b < 1 ? `$${Math.round(b * 1000)}M` : `$${b >= 10 ? Math.round(b) : b.toFixed(b % 1 === 0 ? 0 : 2).replace(/0$/, "")}B`;
export const fmtDate = (iso: string, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }) =>
  new Date(iso.length === 10 ? iso + "T12:00:00" : iso).toLocaleDateString("en-US", opts);
export const fmtMonth = (iso: string) => fmtDate(iso, { month: "short", year: "numeric" });
export const initials = (n: string) =>
  n
    .split(" ")
    .filter((w) => /^[A-Za-zÀ-ÿ]/.test(w))
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const addDaysISO = (n: number, from = new Date()) => {
  const d = new Date(from);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
/** n business days from today (skips Saturday and Sunday), so a follow-up never lands on a weekend. */
export const addBusinessDaysISO = (n: number, from = new Date()) => {
  const d = new Date(from);
  let left = n;
  while (left > 0) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0 && d.getDay() !== 6) left--;
  }
  return addDaysISO(0, d);
};
export function relDays(iso: string) {
  const n = daysSince(iso);
  if (n <= 0) return "today";
  if (n === 1) return "yesterday";
  if (n < 30) return `${n} days ago`;
  const m = Math.round(n / 30);
  return m === 1 ? "1 month ago" : `${m} months ago`;
}
export function verifiedLabel(iso: string | null) {
  if (!iso) return "";
  const n = daysSince(iso);
  if (n <= 0) {
    const d = new Date(iso.length === 10 ? iso + "T12:00:00" : iso);
    return iso.length > 10 ? `today, ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}` : "today";
  }
  return fmtDate(iso, { month: "short", day: "numeric" });
}
export function thisWeekRange(now = new Date()) {
  return { start: new Date(now.getTime() - 7 * DAY), end: new Date(now.getTime() + 60_000) };
}

/** The one-line CBS label on a card. */
/** CSS class for a tie ("strong", "warm", "light"). */
export const tieClass = (t: Pick<Tie, "label">) => t.label.toLowerCase();

export function cbsLine(d: Pick<PersonCardData, "person" | "position">) {
  if (d.position.kind === "peer") return "Current CBS student";
  if (d.position.kind === "speaker") return d.person.cbsProgram && /^columbia\b/i.test(d.person.cbsProgram) ? `${cbsLabel(d.person)} · CBS event speaker` : "CBS event speaker";
  return cbsLabel(d.person);
}
