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
import { fmtDate, isUpcoming, monthsSinceRound, money, roundDateLabel, type Tie } from "./compute";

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
/** "Legora's", "ElevenLabs'". */
export const possessive = (name: string) => (/s$/i.test(name) ? `${name}'` : `${name}'s`);
/** "AI applications" stays "AI applications"; "Health tech" becomes "health tech". Acronyms keep their case. */
const fieldOf = (sector: string) =>
  sector
    .split("/")[0]
    .trim()
    .split(/\s+/)
    .map((w) => (/^[A-Z0-9&]{2,}$/.test(w) || /[A-Z].*[A-Z]/.test(w) ? w : w.toLowerCase()))
    .join(" ");
/** A posted title as it reads in a sentence: "GTM Enablement Program Manager | Housing" -> "GTM Enablement Program Manager, Housing";
 *  a location suffix ("Engagement Manager - New York City") is dropped, since every role here is in New York or remote. */
export const roleProse = (title: string) =>
  title
    .trim()
    .replace(/\s+/g, " ")
    .replace(/\s*[-–—|,(]\s*(New York( City)?|NYC|NY|New York, NY|Remote[^)]*|US|USA|United States)\)?$/i, "")
    .replace(/\s*\|\s*/g, ", ");
/** "as an Engagement Manager", but "as Head of GTM" and "as Chief of Staff". */
const asTitle = (t: string) => (/^(head|chief|vp|vice president|president|director of|general manager|gm)\b/i.test(t) ? `as ${t}` : `as ${/^[AEIOU]/i.test(t) ? "an" : "a"} ${t}`);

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

/**
 * Which role and function the message is about. "Ask about a role" uses the posting the student picked.
 * Otherwise, when the shared ground is the person's function, the message talks about that function,
 * and names a live role in it if there is one; else the first live role in one of the student's functions.
 */
function pickRole(d: DraftInput): { targetRole: Role | undefined; fnId: string } {
  const { profile, person, tie, roles, variant } = d;
  const ok = (r: Role) => !(profile.needsVisa && r.visaStated === "No");
  const picked = variant === 1 && d.roleId ? roles.find((r) => r.id === d.roleId) : undefined;
  if (picked) return { targetRole: picked, fnId: picked.functionId ?? profile.targetFunctions[0] ?? "strategy-ops" };
  const personFn = tie.sameFunction && variant !== 1 ? person.functionId : null;
  if (personFn) return { targetRole: roles.find((r) => r.functionId === personFn && ok(r)), fnId: personFn };
  const targetRole = roles.find((r) => r.functionId && profile.targetFunctions.includes(r.functionId) && ok(r));
  return { targetRole, fnId: targetRole?.functionId ?? profile.targetFunctions[0] ?? "strategy-ops" };
}

export function draftMessage(d: DraftInput): string {
  const { user, profile, person, position, company, tie, roles } = d;
  const first = person.name.split(" ")[0];
  const me = user.firstName || "[your name]";
  const full = [user.firstName, user.lastName].filter(Boolean).join(" ") || "[your name]";
  const { targetRole, fnId } = pickRole(d);
  const fn = phrase(fnId);
  const field = fieldOf(company.sector);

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
  else if (position.kind === "cbs" && !club)
    hooks.push(
      d.variant === 1
        ? "I'm reaching out because we share CBS, and I hoped you could tell me a little about the team."
        : tie.sameFunction && person.functionId
          ? `I'm reaching out because we share CBS, and I'm interested in ${phrase(person.functionId)} work like yours.`
          : "I'm reaching out as a fellow member of the CBS community."
    );
  if (position.kind === "peer") hooks.push(`We're both at CBS, and I saw you've been working with ${company.name}.`);
  if (!hooks.length && tie.events.length) {
    const ev = tie.events[0];
    const when = ev.eventDate ? (ev.eventDate.length >= 10 ? fmtDate(ev.eventDate, { month: "short", day: "numeric" }) : roundDateLabel(ev.eventDate.slice(0, 7))) : "";
    const where = ev.eventName.length < 60 ? `${ev.eventName}${when ? ` (${when})` : ""}` : `CBS${when ? ` on ${when}` : ""}`;
    hooks.push(isUpcoming(ev.eventDate) ? `I saw you're speaking at ${where}, and I'm looking forward to it.` : `I saw that you spoke at ${where}.`);
  }

  // 2. One specific, public company fact.
  const months = monthsSinceRound(company);
  const companyFact =
    months !== null && months <= 6 && company.lastRoundSize && company.stage
      ? `Congratulations on ${possessive(company.name)} ${money(company.lastRoundSize)} ${company.stage}${company.lastRoundDate ? ` in ${roundDateLabel(company.lastRoundDate)}` : ""}.`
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
    if (!mentionsShared(s)) bg = `A bit about me: ${lowerFirst(s)}`;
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
      para(`I'm interested in the ${roleProse(targetRole.titleAsPosted)} role on ${possessive(company.name)} careers page.`, bg),
      `May I ask one question: ${mine ? `would a ${mine} background be a good fit for this team` : "what does the team look for most in this hire"}? Even a brief reply would be very helpful.`,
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
  const interest = `${company.name} is the company I most want to work at. I'm exploring ${fn} roles in ${field}${targetRole ? `, and I noticed the ${roleProse(targetRole.titleAsPosted)} role` : ""}.`;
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

/** The connection, said plainly: why this person, in one sentence. Only claims what the tie data shows.
 *  Asking about a role (variant 1) never says the person's work is the job you want, since the role you picked
 *  may be in a different function; it says why they are the right person to ask. */
function relevance(d: DraftInput, withRole = true): string {
  const { tie, position, company, title, variant } = d;
  const t = (title || "").split(/,| - | – | \| | \(/)[0].trim();
  // Only name a real job title ("as a Chief of Staff"); a bare function or headline ("Product", "Doing cool things") reads oddly.
  const asRole = withRole && t && t.length <= 42 && ROLE_WORD.test(t) && !/^team member$/i.test(t) ? ` ${asTitle(t)}` : "";
  const emp = tie.sharedEmployers[0];
  const club = tie.sharedClubs[0]?.club;
  const ev = tie.sharedClubs[0] ?? tie.events[0];
  // Say only what the data shows: that they spoke (or will speak), never that the student attended.
  const where = club ? `the ${clubShort(club)}` : ev && ev.eventName && ev.eventName.length < 40 ? ev.eventName : "CBS";
  const talk = ev ? (isUpcoming(ev.eventDate) ? `I saw that you're speaking at ${where}` : `I saw that you spoke at ${where}`) : "";

  if (variant === 1) {
    if (emp && position.kind === "cbs") return `We share CBS and ${emp} roots, so you're the first person I wanted to ask.`;
    if (emp && position.kind === "peer") return `We share CBS and ${emp} roots, and you know ${company.name} from the inside.`;
    if (emp) return `We both worked at ${emp}, so you're the first person I wanted to ask.`;
    if (talk) return `${talk}, so I hoped you might be the right person to ask.`;
    if (position.kind === "peer") return `We're both at CBS, and you know ${company.name} from the inside.`;
    if (position.kind === "cbs") return `We share CBS roots, and you'd know the team better than anyone.`;
    return `You'd know the team better than anyone.`;
  }
  const want = `${company.name} is the company I most want to work at`;
  if (emp && position.kind === "cbs") return `We share CBS and ${emp} roots, and your move to ${company.name}${asRole} is exactly the path I hope to take.`;
  if (emp && position.kind === "peer") return `We share CBS and ${emp} roots, and since you worked at ${company.name}, your perspective would be very helpful.`;
  if (emp) return `We both worked at ${emp}, and your move to ${company.name}${asRole} is exactly the path I hope to take.`;
  if (talk) return `${talk}, and ${want}.`;
  if (position.kind === "peer") return `We're both at CBS, and since you worked at ${company.name}, your perspective would be very helpful.`;
  if (position.kind === "cbs" && tie.sameFunction) return `We share CBS roots, and your work at ${company.name}${asRole} is the work I hope to do next.`;
  if (position.kind === "cbs") return `We share CBS roots, and ${want}.`;
  return `${want[0].toUpperCase()}${want.slice(1)}.`;
}

/** A connection note that fits LinkedIn's 300-character limit: who I am, why you (the connection), one small ask. */
export function draftLinkedInNote(d: DraftInput): string {
  const { profile, person, company, tie } = d;
  const first = person.name.split(" ")[0];
  const yr = profile.classYear ? ` '${profile.classYear.slice(-2)}` : "";
  const bg = shortBackground(profile, tie);
  const prog = profile.program === "EMBA" ? "EMBA" : "MBA";
  const meLong = `I'm a CBS${yr} ${prog}${bg && !tie.sharedEmployers.length ? ` with a ${bg} background` : ""}`;
  // "I'm a CBS '27 MBA exploring ..." reads better without a comma unless a background clause precedes it.
  const sep = meLong === `I'm a CBS${yr} ${prog}` ? "" : ",";
  const me = `I'm a CBS${yr} ${prog}`;
  const field = fieldOf(company.sector);
  const { targetRole, fnId } = pickRole(d);
  const fn = phrase(fnId);
  // Name the exact posting when it fits; fall back to the short title ("Engagement Manager") only if needed.
  const roleFull = targetRole ? roleProse(targetRole.titleAsPosted) : undefined;
  const role = targetRole?.titleAsPosted.split(/ [-–—|(,] /)[0].trim();
  const why = relevance(d, d.variant !== 1);
  const q = bg ? `would a ${bg} background be a good fit for the team` : "what does the team value most in this role";
  const options: string[] =
    d.variant === 1 && role
      ? [
          `Hi ${first}, ${meLong}${sep} interested in the ${roleFull} role at ${company.name}. ${why} May I ask: ${q}? Even a brief reply would be very helpful. Thank you.`,
          `Hi ${first}, ${me} interested in the ${roleFull} role. ${why} May I ask: ${q}? A brief reply would be very helpful. Thank you.`,
          `Hi ${first}, ${me} interested in the ${roleFull} role. ${why} May I ask: ${q}? Thank you.`,
          `Hi ${first}, ${meLong}${sep} interested in the ${role} role at ${company.name}. ${why} May I ask: ${q}? Even a brief reply would be very helpful. Thank you.`,
          `Hi ${first}, ${me} interested in the ${role} role. ${why} May I ask: ${q}? A brief reply would be very helpful. Thank you.`,
          `Hi ${first}, ${me} interested in the ${role} role. ${why} May I ask: ${q}? Thank you.`,
          `Hi ${first}, ${me} interested in the ${role} role at ${company.name}. May I ask: ${q}? Thank you.`,
        ]
      : d.variant === 2
        ? [
            `Hi ${first}, ${meLong}${sep} exploring ${fn} work. ${why} If ${company.name} has a scoped ${fn} project this spring, I would be glad to take it on part-time. Would you be open to a brief call? Thank you.`,
            `Hi ${first}, ${me} exploring ${fn} work. ${why} If ${company.name} has a scoped project this spring, I would be glad to take it on part-time. Would you be open to a brief call?`,
            `Hi ${first}, ${me}. ${why} If ${company.name} has a scoped project this spring, I would be glad to help part-time. Would you be open to a brief call?`,
            `Hi ${first}, ${me}. If ${company.name} has a scoped ${fn} project this spring, I would be glad to help part-time. Would you be open to a brief call?`,
          ]
        : [
            ...(why.includes("most want to work at")
              ? []
              : [
                  `Hi ${first}, ${meLong}${sep} exploring ${fn} roles in ${field}, and ${company.name} is the company I most want to work at. ${why} Would you be open to a 15-minute conversation? Thank you.`,
                  `Hi ${first}, ${me} exploring ${fn} roles, and ${company.name} is the company I most want to work at. ${why} Would you be open to a 15-minute conversation? Thank you.`,
                ]),
            `Hi ${first}, ${meLong}${sep} exploring ${fn} roles in ${field}. ${why} Would you be open to a 15-minute conversation in the coming weeks? I would value your advice. Thank you.`,
            `Hi ${first}, ${meLong}${sep} exploring ${fn} roles in ${field}. ${why} Would you be open to a 15-minute conversation in the coming weeks? Thank you.`,
            `Hi ${first}, ${me} exploring ${fn} roles. ${why} Would you be open to a 15-minute conversation in the coming weeks? Thank you.`,
            `Hi ${first}, ${me} exploring ${fn}. ${why} Would you be open to a brief conversation? Thank you.`,
            `Hi ${first}, ${me} exploring ${fn} at ${company.name}. Would you be open to a brief conversation?`,
          ];
  return options.find((o) => o.length <= LINKEDIN_LIMIT) ?? options[options.length - 1].slice(0, LINKEDIN_LIMIT);
}
