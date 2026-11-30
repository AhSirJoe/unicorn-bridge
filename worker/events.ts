/*
 * Speaker ties from CBS's public events calendar feed (published for calendar subscriptions;
 * no sign-in, no scraping of logged-in pages). Each event's description is read for outside
 * speakers, panelists and moderators, with their company. Results go into a review queue:
 * a speaker appears on a company page only after the team approves the tie.
 * Members-only club events are not in the feed; the team adds those by hand with a link.
 */
import { extractSpeakersAI, type EventText } from "./ai";
import type { Env } from "./env";

export const CBS_FEED = "https://groups.gsb.columbia.edu/ical/cbs/ical_cbs.ics";

interface FeedEvent extends EventText {
  date: string;
  club: string;
  url: string;
}

export function parseIcs(text: string): FeedEvent[] {
  const unfolded = text.replace(/\r?\n[ \t]/g, "");
  const unesc = (s: string) => s.replace(/\\n/gi, "\n").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\\\/g, "\\");
  return unfolded
    .split("BEGIN:VEVENT")
    .slice(1)
    .map((block) => {
      const get = (k: string) => block.match(new RegExp(`^${k}(?:;[^:\\n]*)?:(.*)$`, "m"))?.[1]?.trim() ?? "";
      const url = get("URL");
      const id = url.match(/id=(\d+)/)?.[1] ?? get("UID");
      const d = get("DTSTART");
      return {
        id,
        title: unesc(get("SUMMARY")),
        description: unesc(get("DESCRIPTION")),
        date: d ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : "",
        club: block.match(/club_acronym:(.*)/)?.[1]?.trim() ?? "",
        url,
      };
    });
}

const SPEAKER_HINT = /featuring|speaker|panel|fireside|conversation with|in conversation|keynote|moderat|presents:|lunch (and|&) learn|founder|ceo\b|head of|partner at|vice president|\bvp\b|director/i;
const SOCIAL = /^(FOOTBALL|OSA|GOURMET|CBSARTSOCIETY|SPIRITS)$/;

/** Rules fallback when no AI key: "Name, Title, Company" or "Name (Title, Company)" lines. */
function extractByRules(e: FeedEvent) {
  const out: { name: string; title: string; company: string }[] = [];
  const re = /([A-Z][a-zA-Z'.-]+(?: [A-Z][a-zA-Z'.-]+){1,3})(?: '\d\d)?\s*(?:,|\(|–|-)\s*((?:Co-?[Ff]ounder|Founder|CEO|Chief|Head|VP|Vice President|Director|Partner|President|Managing|Principal|General Manager|SVP|EVP)[^,()\n;]{0,60})(?:,| at | of | @ )\s*([A-Z][^,()\n;.]{1,50})/g;
  for (const m of `${e.title}\n${e.description}`.matchAll(re)) out.push({ name: m[1].trim(), title: m[2].trim(), company: m[3].trim() });
  return out;
}

export async function importSpeakerCandidates(env: Env) {
  const res = await fetch(CBS_FEED, { headers: { "User-Agent": "ProjectBridge/1.0 (CBS student project)" } });
  if (!res.ok) throw new Error(`Feed HTTP ${res.status}`);
  const events = parseIcs(await res.text()).filter((e) => !SOCIAL.test(e.club) && SPEAKER_HINT.test(`${e.title} ${e.description.slice(0, 1500)}`));
  const known = new Set(
    (await env.DB.prepare("SELECT event_id || '|' || lower(speaker_name) AS k FROM speaker_candidate").all<{ k: string }>()).results.map((r) => r.k)
  );
  const fresh = events.filter((e) => ![...known].some((k) => k.startsWith(`${e.id}|`)));
  const companies = (await env.DB.prepare("SELECT id, name FROM company").all<{ id: string; name: string }>()).results;
  const match = (name: string) => companies.find((c) => c.name.toLowerCase() === name.toLowerCase().replace(/\.ai$|, inc\.?$/i, "").trim())?.id ?? null;

  const ai = await extractSpeakersAI(env, fresh);
  const rows: { event: FeedEvent; name: string; title: string; company: string; status: string }[] = [];
  if (ai) {
    for (const s of ai) {
      const event = fresh.find((e) => e.id === s.event_id);
      if (event) rows.push({ event, name: s.name, title: s.title, company: s.company, status: s.company_status });
    }
  } else {
    for (const e of fresh) for (const s of extractByRules(e)) rows.push({ event: e, ...s, status: "unknown" });
  }

  const now = new Date().toISOString();
  const stmts = rows.map((r) => {
    const startup = r.status === "venture_backed" ? "yes" : r.status === "unknown" ? "unknown" : "no";
    const companyId = match(r.company);
    const decision = startup === "no" ? "reject" : companyId ? "review" : startup === "yes" ? "add_company" : "review";
    return env.DB.prepare(
      `INSERT INTO speaker_candidate (id, event_id, event_date, club, event_title, speaker_name, speaker_title, company_name, company_status, startup, company_id, decision, reason, source, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'feed', ?)`
    ).bind(
      crypto.randomUUID(),
      r.event.id,
      r.event.date,
      r.event.club,
      r.event.title,
      r.name,
      r.title,
      r.company,
      r.status,
      startup,
      companyId,
      decision,
      ai ? "Read by AI from the event description" : "Read by rules from the event description",
      now
    );
  });
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  return { eventsInFeed: events.length, newEvents: fresh.length, candidates: rows.length, usedAI: !!ai };
}
