/*
 * Message drafter (BRD Screen 2B). Builds a first draft from the student's set-up, the person's
 * CBS tie and public company facts. The student edits it, copies it, sends it from their own
 * email or LinkedIn and marks it as sent. Bridge never sends anything.
 *
 * Rules: only claim what the student told us or what is public. The CBS tie is stated exactly as
 * strongly as we know it ("fellow CBS" only for a CBS-affiliated person; a speaker is thanked for the
 * talk). No repeated employer, and every company line cites a specific public fact.
 */
import type { Company, Person, Position, Profile, Role, User } from "../data/types";
import { clubShort, employerKey, fnName } from "../data/helpers";
import { isUpcoming, monthsSinceRound, money, roundDateLabel, type Tie } from "./compute";

const FN_PHRASE: Record<string, string> = {
  product: "product",
  "strategy-ops": "strategy and operations",
  deployment: "deployment and customer strategy",
  gtm: "go-to-market",
  partnerships: "partnerships",
  "growth-marketing": "growth and marketing",
  finance: "strategic finance",
  cos: "chief of staff",
};
const phrase = (id: string) => FN_PHRASE[id] ?? fnName(id).toLowerCase();
const joinList = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function studentLine(profile: Profile) {
  const now = new Date();
  const academicEnd = now.getMonth() >= 6 ? now.getFullYear() + 1 : now.getFullYear();
  const yr = Number(profile.classYear);
  if (profile.program === "MBA") {
    if (yr === academicEnd) return "a second-year MBA student at Columbia Business School";
    if (yr === academicEnd + 1) return "a first-year MBA student at Columbia Business School";
    return `an MBA student (Class of ${profile.classYear}) at Columbia Business School`;
  }
  if (profile.program === "EMBA") return "an Executive MBA student at Columbia Business School";
  if (profile.program === "MS") return "a master's student at Columbia Business School";
  return "a student at Columbia Business School";
}

export interface DraftInput {
  user: User;
  profile: Profile;
  person: Person;
  position: Position;
  title: string;
  company: Company;
  tie: Tie;
  roles: Role[]; // live roles at the company
  roleId?: string | null; // the posting the student picked for "Ask about a role"
  variant: number;
}

export const DRAFT_VARIANTS = ["Coffee chat", "Ask about a role", "Offer a scoped project"] as const;

export function draftMessage(d: DraftInput): string {
  const { user, profile, person, position, company, tie, roles } = d;
  const first = person.name.split(" ")[0];
  const me = user.firstName || "[your name]";
  const full = [user.firstName, user.lastName].filter(Boolean).join(" ") || "[your name]";
  const targetRole = (d.roleId ? roles.find((r) => r.id === d.roleId) : undefined) ?? roles.find((r) => r.functionId && profile.targetFunctions.includes(r.functionId) && !(profile.needsVisa && r.visaStated === "No"));
  const fnId = targetRole?.functionId ?? (person.functionId && profile.targetFunctions.includes(person.functionId) ? person.functionId : profile.targetFunctions[0]) ?? "strategy-ops";
  const fn = phrase(fnId);
  const field = lowerFirst(company.sector.split("/")[0].trim());

  // 1. Why I'm writing to you, from the strongest tie, stated exactly as strongly as we know it.
  const hooks: string[] = [];
  const club = tie.sharedClubs[0];
  if (club)
    hooks.push(
      isUpcoming(club.eventDate)
        ? `I'm in the ${clubShort(club.club!)} and saw you're speaking with us${club.eventDate ? ` in ${roundDateLabel(club.eventDate.slice(0, 7))}` : ""}.`
        : `I'm in the ${clubShort(club.club!)} and saw that you spoke with us${club.eventDate ? ` in ${roundDateLabel(club.eventDate.slice(0, 7))}` : ""}.`
    );
  const shared = tie.sharedEmployers[0];
  if (shared) hooks.push(position.kind === "cbs" && !club ? `We both worked at ${shared}, and we share CBS as well.` : `We both worked at ${shared}.`);
  else if (position.kind === "cbs" && !club) hooks.push(tie.sameFunction ? `I'm reaching out as a fellow CBS student interested in ${fn} work like yours.` : "I'm reaching out as a fellow member of the CBS community.");
  if (position.kind === "peer") hooks.push(`We're both at CBS, and I saw you've been working with ${company.name}.`);
  if (!hooks.length && tie.events.length) {
    const ev = tie.events[0];
    const where = `${ev.eventName.length < 60 ? ev.eventName : "a CBS event"}${ev.eventDate ? ` (${roundDateLabel(ev.eventDate.slice(0, 7))})` : ""}`;
    hooks.push(isUpcoming(ev.eventDate) ? `I saw you're speaking at ${where}, and I'm looking forward to it.` : `I saw that you spoke at ${where}.`);
  }

  // 2. One specific, public company fact.
  const months = monthsSinceRound(company);
  const companyFact =
    months !== null && months <= 6 && company.lastRoundSize && company.stage
      ? `Congratulations on ${company.name}'s ${money(company.lastRoundSize)} ${company.stage}${company.lastRoundDate ? ` in ${roundDateLabel(company.lastRoundDate)}` : ""}.`
      : roles.length >= 5
        ? `I've noticed ${company.name} is hiring across the business in New York.`
        : "";

  // 3. Background, without repeating an employer the hook already names.
  const sharedKeys = new Set(tie.sharedEmployers.map(employerKey));
  const mentionsShared = (t: string) => tie.sharedEmployers.some((n) => new RegExp(`(^|[^A-Za-z])${escapeRe(n)}([^A-Za-z]|$)`, "i").test(t));
  let bg = "";
  const raw = profile.background.trim().replace(/\s+/g, " ");
  if (raw) {
    let s = (raw.match(/^.+?[.!?](\s|$)/)?.[0] ?? raw).trim();
    if (s.length > 220) s = s.slice(0, 217).replace(/\s+\S*$/, "") + "…";
    if (!/[.!?…]$/.test(s)) s += ".";
    if (!mentionsShared(s)) bg = `A bit about me: ${s}`;
  } else {
    const others = profile.pastEmployers.filter((e) => !sharedKeys.has(employerKey(e)));
    if (others.length) bg = `${shared ? "I also worked" : "Before CBS, I worked"} at ${joinList(others)}.`;
  }

  const intro = `I'm ${me}, ${studentLine(profile)}. ${hooks.join(" ")}`.trim();
  const para = (...xs: string[]) => xs.filter(Boolean).join(" ");
  const out = (...blocks: string[]) => blocks.filter(Boolean).join("\n\n");

  if (d.variant === 1 && targetRole) {
    // A small ask they can answer in one line, right in the thread.
    const mine = shortBackground(profile, tie);
    return out(
      `Hi ${first},`,
      intro,
      para(`I'm interested in the ${targetRole.titleAsPosted.trim()} role on ${company.name}'s careers page.`, bg),
      `One quick question, if you have a second: ${mine ? `would a ${mine} background be a fit for this team` : "what does the team look for most in this hire"}? A one-line reply would help a lot.`,
      `Thank you,\n${full}`
    );
  }
  if (d.variant === 2) {
    return out(
      `Hi ${first},`,
      intro,
      para(companyFact, bg),
      `I'm exploring ${fn} work in ${field}. If there's a scoped project the team hasn't had time for, I'd be glad to take it on part-time this spring. Would you be open to a 15-minute call to see if something fits?`,
      `Best,\n${full}`
    );
  }
  const interest = targetRole ? `I noticed the ${targetRole.titleAsPosted.trim()} role, and I'm exploring ${fn} roles in ${field}.` : `I'm exploring ${fn} roles in ${field}.`;
  return out(
    `Hi ${first},`,
    intro,
    para(companyFact, interest),
    bg,
    `Would you have 15 minutes in the next couple of weeks? I'd love to hear how you think about ${fn} at ${company.name} and what makes someone successful on your team.`,
    `Thank you,\n${full}`
  );
}

/* ---------- LinkedIn connection notes (300 characters) ---------- */
export const LINKEDIN_LIMIT = 300;

/** "consulting" from EY-Parthenon/McKinsey, "banking" from J.P. Morgan, otherwise "ex-<employer>". */
function shortBackground(profile: Profile, tie: Tie): string {
  const emp = profile.pastEmployers[0];
  if (!emp) return "";
  const k = employerKey(emp);
  if (["mckinsey", "bcg", "bain", "deloitte", "accenture", "ey", "pwc", "kearney", "oliverwyman"].includes(k)) return "consulting";
  if (["goldman", "jpm", "morganstanley", "citi", "bofa", "evercore", "lazard", "cowen"].includes(k)) return "banking";
  return tie.sharedEmployers.length ? "" : `${emp}`;
}

const ROLE_WORD = /\b(manager|director|head|lead|vp|vice president|chief|officer|associate|analyst|engineer|strategist|executive|founder|co-founder|ceo|coo|cfo|cto|cro|cmo|cpo|president|partner|principal|consultant|specialist|advisor|intern|recruiter|scientist|designer|architect|generalist|gm)\b/i;

/** The connection, said plainly: why this person, in one sentence. Only claims what the tie data shows. */
function relevance(d: DraftInput, withRole = true): string {
  const { tie, position, company, title } = d;
  const t = (title || "").split(/,| - | – | \| | \(/)[0].trim();
  // Only name a real job title ("as a Chief of Staff"); a bare function or headline ("Product", "Doing cool things") reads oddly.
  const asRole = withRole && t && t.length <= 42 && ROLE_WORD.test(t) && !/^team member$/i.test(t) ? ` as ${/^[AEIOU]/i.test(t) ? "an" : "a"} ${t}` : "";
  const emp = tie.sharedEmployers[0];
  const club = tie.sharedClubs[0]?.club;
  if (emp && position.kind === "cbs") return `We share CBS and ${emp} roots, and your move to ${company.name}${asRole} is exactly the path I hope to take.`;
  if (emp && position.kind === "peer") return `We share CBS and ${emp} roots, and since you worked at ${company.name}, your take would help me a lot.`;
  if (emp) return `We both worked at ${emp}, and your move to ${company.name}${asRole} is exactly the path I hope to take.`;
  const ev = tie.sharedClubs[0] ?? tie.events[0];
  if (ev && isUpcoming(ev.eventDate)) return `I'm looking forward to your talk at ${club ? `the ${clubShort(club)}` : ev.eventName && ev.eventName.length < 40 ? ev.eventName : "CBS"}, and ${company.name} is high on my list.`;
  if (club) return `Your ${clubShort(club)} talk at CBS stuck with me, and ${company.name} is high on my list.`;
  if (tie.events[0]) return `Your talk at CBS stuck with me, and ${company.name} is high on my list.`;
  if (position.kind === "peer") return `We're both at CBS, and since you worked at ${company.name}, your honest take would help me a lot.`;
  if (position.kind === "cbs" && tie.sameFunction) return `We share CBS roots, and your work at ${company.name}${asRole} is the work I hope to do next.`;
  if (position.kind === "cbs") return `We share CBS roots, and I'd love to hear how you landed at ${company.name}${asRole}.`;
  return `I'd love to hear how you landed at ${company.name}${asRole}.`;
}

/** A connection note that fits LinkedIn's 300-character limit: who I am, why you (the connection), one small ask. */
export function draftLinkedInNote(d: DraftInput): string {
  const { profile, person, company, tie, roles } = d;
  const first = person.name.split(" ")[0];
  const yr = profile.classYear ? ` '${profile.classYear.slice(-2)}` : "";
  const bg = shortBackground(profile, tie);
  const prog = profile.program === "EMBA" ? "EMBA" : "MBA";
  const meLong = `I'm a CBS${yr} ${prog}${bg && !tie.sharedEmployers.length ? ` with a ${bg} background` : ""}`;
  // "I'm a CBS '27 MBA exploring ..." reads better without a comma unless a background clause precedes it.
  const sep = meLong === `I'm a CBS${yr} ${prog}` ? "" : ",";
  const me = `I'm a CBS${yr} ${prog}`;
  const sector = company.sector.split("/")[0].trim();
  const field = sector === sector.toUpperCase() ? sector : sector.toLowerCase();
  const targetRole = (d.roleId ? roles.find((r) => r.id === d.roleId) : undefined) ?? roles.find((r) => r.functionId && profile.targetFunctions.includes(r.functionId) && !(profile.needsVisa && r.visaStated === "No"));
  const fnId = targetRole?.functionId ?? profile.targetFunctions[0] ?? "strategy-ops";
  const fn = phrase(fnId);
  // Name the exact posting when it fits; fall back to the short title ("Engagement Manager") only if needed.
  const roleFull = targetRole?.titleAsPosted.trim().replace(/\s+/g, " ");
  const role = targetRole?.titleAsPosted.split(/ [-–—|(] /)[0].trim();
  const why = relevance(d, d.variant !== 1);
  const q = bg ? `would a ${bg} background fit the team` : "what does the team value most in this role";
  const options: string[] =
    d.variant === 1 && role
      ? [
          `Hi ${first}! ${meLong}${sep} applying for the ${roleFull} role at ${company.name}. ${why} Quick question: ${q}? Even a one-line reply would mean a lot. Thanks!`,
          `Hi ${first}! ${me} applying for the ${roleFull} role. ${why} Quick question: ${q}? A one-line reply would mean a lot. Thanks!`,
          `Hi ${first}! ${me} applying for the ${roleFull} role. ${why} Quick q: ${q}? Thanks!`,
          `Hi ${first}! ${meLong}${sep} applying for the ${role} role at ${company.name}. ${why} Quick question: ${q}? Even a one-line reply would mean a lot. Thanks!`,
          `Hi ${first}! ${me} applying for the ${role} role. ${why} Quick question: ${q}? A one-line reply would mean a lot. Thanks!`,
          `Hi ${first}! ${me} applying for the ${role} role. ${why} Quick q: ${q}? Thanks!`,
          `Hi ${first}! ${me} applying for the ${role} role at ${company.name}. Quick q: ${q}? Thanks!`,
        ]
      : d.variant === 2
        ? [
            `Hi ${first}! ${meLong}${sep} exploring ${fn}. ${why} If ${company.name} has a scoped ${fn} project this spring, I'd gladly take it on part-time. Open to a quick chat? Thanks!`,
            `Hi ${first}! ${me} exploring ${fn}. ${why} If ${company.name} has a scoped project this spring, I'd take it on part-time. Open to a quick chat?`,
            `Hi ${first}! ${me}. If ${company.name} has a scoped ${fn} project this spring, I'd take it on part-time. Open to a quick chat?`,
          ]
        : [
            `Hi ${first}! ${meLong}${sep} exploring ${fn} roles in ${field}. ${why} Would you be open to a 15-minute chat in the next few weeks? I'd be grateful for any advice. Thanks!`,
            `Hi ${first}! ${meLong}${sep} exploring ${fn} roles in ${field}. ${why} Would you be open to a 15-minute chat in the next few weeks? Thanks!`,
            `Hi ${first}! ${me} exploring ${fn} roles. ${why} Would you be open to a 15-minute chat in the next few weeks? Thanks!`,
            `Hi ${first}! ${me} exploring ${fn}. ${why} Open to a quick chat? Thanks!`,
            `Hi ${first}! ${me} exploring ${fn} at ${company.name}. Open to a quick chat?`,
          ];
  return options.find((o) => o.length <= LINKEDIN_LIMIT) ?? options[options.length - 1].slice(0, LINKEDIN_LIMIT);
}
