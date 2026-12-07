/*
 * Project Bridge API (Cloudflare Worker). Static app files are served by Workers assets;
 * every /api/* request comes here first.
 *
 * Privacy rules applied here, so the browser never receives what it must not show:
 *  - only people with a visible card (card_kind != hidden) and no opt-out are sent
 *  - per-person message counts are never sent to students; only a "busy" flag at the CMC's threshold
 *  - other students' names never leave the server, except classmates who opted in as peers
 */
import { buildBundle, bundleToSql, parseCsv, type Row } from "../shared/seed";
import { COLUMBIA_EMAIL, devCookie, identify, type Identity } from "./auth";
import { importSpeakerCandidates } from "./events";
import { refreshRoles } from "./roles";
import { parseResume } from "./resume";
import { csvOf, exportTables } from "./export";
import { clearDemoActivity, seedDemoActivity } from "./demo";
import { cleanTitle } from "../shared/titles";
import type { Env } from "./env";

type Ctx = { req: Request; env: Env; url: URL; who: Identity | null; params: Record<string, string>; exec: ExecutionContext };
type Handler = (c: Ctx) => Promise<Response>;

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });
const err = (status: number, message: string) => json({ error: message }, status);
const nowIso = () => new Date().toISOString();
const today = () => nowIso().slice(0, 10);
/** Verified on the event date once it has passed; a talk still ahead was verified today, never in the future. */
const verifiedOn = (eventDate?: string | null) => (eventDate && eventDate.slice(0, 10) <= today() ? eventDate.slice(0, 10) : today());
const uid = (p: string) => `${p}-${crypto.randomUUID().slice(0, 12)}`;
const parse = <T>(s: string | null | undefined, d: T): T => {
  try {
    return s ? (JSON.parse(s) as T) : d;
  } catch {
    return d;
  }
};

/* ---------- Routing ---------- */
const routes: [string, RegExp, Handler, "public" | "user" | "team"][] = [];
const on = (method: string, path: string, h: Handler, access: "public" | "user" | "team" = "user") =>
  routes.push([method, new RegExp(`^${path.replace(/:(\w+)/g, "(?<$1>[^/]+)")}$`), h, access]);

export default {
  async fetch(req: Request, env: Env, exec: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    for (const [method, re, h, access] of routes) {
      const m = url.pathname.match(re);
      if (!m || method !== req.method) continue;
      const who = await identify(req, env);
      if (access !== "public" && !who) return err(401, "Sign in with your Columbia email");
      if (access === "team" && !who!.isTeam) return err(403, "Product team only");
      try {
        return await h({ req, env, url, who, params: m.groups ?? {}, exec });
      } catch (e) {
        console.error(e);
        return err(500, (e as Error).message ?? "Something went wrong");
      }
    }
    return err(404, "Not found");
  },
  // The cron fires daily; the refresh runs only when the CMC's chosen interval has passed.
  async scheduled(_event: ScheduledController, env: Env, exec: ExecutionContext) {
    const every = Number((await env.DB.prepare("SELECT value FROM setting WHERE key = 'refresh_every_days'").first<{ value: string }>())?.value ?? 30);
    const last = (await env.DB.prepare("SELECT finished_at FROM refresh_run WHERE kind = 'roles' AND finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1").first<{ finished_at: string }>())?.finished_at;
    if (last && Date.now() - new Date(last).getTime() < every * 864e5 - 36e5) return;
    exec.waitUntil(refreshRoles(env).then((s) => console.log("Scheduled roles refresh", JSON.stringify(s))));
  },
} satisfies ExportedHandler<Env>;

/** The CMC's inclusion bar for companies: total raised, in $M (default $50M). */
async function minRaisedMusd(env: Env) {
  const v = (await env.DB.prepare("SELECT value FROM setting WHERE key = 'min_raised_musd'").first<{ value: string }>())?.value;
  return v === undefined ? 50 : Number(v) || 0;
}

/* ---------- Session ---------- */
async function userFor(env: Env, email: string) {
  let u = await env.DB.prepare("SELECT * FROM app_user WHERE email = ?").bind(email).first<Record<string, string>>();
  if (!u) {
    const id = uid("u");
    await env.DB.prepare("INSERT INTO app_user (id, email, created_at) VALUES (?, ?, ?)").bind(id, email, nowIso()).run();
    u = { id, email, first_name: "", last_name: "", created_at: nowIso() };
  }
  return { id: u.id, email: u.email, firstName: u.first_name, lastName: u.last_name, createdAt: u.created_at, resumeName: u.resume_name || null, resumeSize: Number(u.resume_size) || 0, resumeKey: u.resume_key || null };
}

on("GET", "/api/session", async ({ env, who }) => {
  if (!who) return json({ user: null, authMode: env.AUTH_MODE });
  const user = { ...(await userFor(env, who.email)), resumeKey: undefined }; // the storage key stays server-side
  return json({ user, isTeam: who.isTeam, authMode: env.AUTH_MODE });
}, "public");

// Local development only: the sign-in code is shown on screen instead of emailed.
const devCodes = new Map<string, string>();
on("POST", "/api/dev/request-code", async ({ req, env }) => {
  if (env.AUTH_MODE !== "dev") return err(404, "Not found");
  const { email } = (await req.json()) as { email: string };
  if (!COLUMBIA_EMAIL.test(email ?? "")) return err(400, "Use a Columbia email address");
  const code = String(Math.floor(100000 + Math.random() * 900000));
  devCodes.set(email.toLowerCase(), code);
  return json({ code });
}, "public");
on("POST", "/api/dev/verify", async ({ req, env }) => {
  if (env.AUTH_MODE !== "dev") return err(404, "Not found");
  const { email, code } = (await req.json()) as { email: string; code: string };
  const e = (email ?? "").toLowerCase();
  if (!devCodes.get(e) || devCodes.get(e) !== String(code).trim()) return err(400, "That code doesn't match");
  devCodes.delete(e);
  return json({ ok: true }, 200, { "Set-Cookie": devCookie(e) });
}, "public");
on("POST", "/api/signout", async ({ env }) =>
  env.AUTH_MODE === "dev" ? json({ ok: true }, 200, { "Set-Cookie": devCookie(null) }) : json({ ok: true, redirect: "/cdn-cgi/access/logout" }),
"public");

/* ---------- Everything the app shows ---------- */
on("GET", "/api/data", async ({ env, who }) => {
  const me = await userFor(env, who!.email);
  const threshold = Number((await env.DB.prepare("SELECT value FROM setting WHERE key = 'busy_threshold'").first<{ value: string }>())?.value ?? 5);
  const week = new Date(Date.now() - 7 * 864e5).toISOString();
  const month = new Date(Date.now() - 30 * 864e5).toISOString();
  const minRaised = await minRaisedMusd(env);
  const [companies, roles, people, positions, affiliations, busy, replies, peers, profile, saved, mine, interest, flags, lastRun, engagements, contacts, roleTracks] = await env.DB.batch<Record<string, unknown>>([
    // The CMC's inclusion bar (total raised). A company with no reported total stays in: someone added it on purpose.
    env.DB.prepare("SELECT * FROM company WHERE hidden = 0 AND (total_raised_musd IS NULL OR total_raised_musd >= ?) ORDER BY name").bind(minRaised),
    env.DB.prepare("SELECT id, company_id, title_as_posted, function, job_type, seniority, location, pay_stated, pay_evidence, visa_stated, visa_evidence, posting_url, posted_date, source, first_seen, last_verified FROM role WHERE business = 1 AND closed_at IS NULL"),
    env.DB.prepare(
      `SELECT DISTINCT p.id, p.name, p.linkedin_url, p.headline, p.cbs_program, p.cbs_class_year, p.profile_checked, p.current_title, p.start_month, p.location, p.past_employers, p.function, p.source, p.source_url, p.last_verified
       FROM person p JOIN position x ON x.person_id = p.id WHERE x.card_kind != 'hidden' AND p.opted_out = 0`
    ),
    env.DB.prepare(
      `SELECT x.id, x.person_id, x.company_id, x.title, x.relationship, x.card_kind, x.source_url, x.last_verified
       FROM position x JOIN person p ON p.id = x.person_id WHERE x.card_kind != 'hidden' AND p.opted_out = 0`
    ),
    env.DB.prepare(
      `SELECT a.* FROM affiliation a JOIN person p ON p.id = a.person_id WHERE a.status = 'approved' AND p.opted_out = 0`
    ),
    // Simulated demo students never change what students see about real people.
    env.DB.prepare("SELECT person_id FROM interaction WHERE type = 'Message sent' AND date >= ? AND user_id NOT LIKE 'demo-%' GROUP BY person_id HAVING COUNT(*) >= ?").bind(week, threshold),
    env.DB.prepare("SELECT company_id, COUNT(*) AS n FROM interaction WHERE type = 'Reply' AND date >= ? AND user_id NOT LIKE 'demo-%' GROUP BY company_id").bind(month),
    env.DB.prepare(
      `SELECT u.id, u.first_name, u.last_name, pr.program, pr.class_year, pr.past_employers FROM profile pr JOIN app_user u ON u.id = pr.user_id WHERE pr.peer_opt_in = 1 AND u.id != ?`
    ).bind(me.id),
    env.DB.prepare("SELECT * FROM profile WHERE user_id = ?").bind(me.id),
    env.DB.prepare("SELECT * FROM saved WHERE user_id = ?").bind(me.id),
    env.DB.prepare("SELECT * FROM interaction WHERE user_id = ? ORDER BY date DESC").bind(me.id),
    env.DB.prepare("SELECT id, company_id, resume_name, resume_size, consent, joined, removed FROM interest WHERE user_id = ?").bind(me.id),
    env.DB.prepare("SELECT * FROM flag WHERE user_id = ?").bind(me.id),
    env.DB.prepare("SELECT finished_at, status FROM refresh_run WHERE kind = 'roles' AND finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1"),
    env.DB.prepare("SELECT * FROM company_engagement ORDER BY academic_year DESC, event_date DESC"),
    env.DB.prepare("SELECT * FROM contact WHERE user_id = ?").bind(me.id),
    env.DB.prepare("SELECT * FROM role_track WHERE user_id = ?").bind(me.id),
  ]);
  // Everything else follows the companies in scope.
  const inScope = new Set(companies.results.map((c) => c.id as string));
  const keep = <T extends Record<string, unknown>>(rows: T[]) => rows.filter((r) => inScope.has(r.company_id as string));
  roles.results = keep(roles.results);
  positions.results = keep(positions.results);
  const visiblePeople = new Set(positions.results.map((x) => x.person_id as string));
  people.results = people.results.filter((x) => visiblePeople.has(x.id as string));
  // Speaker ties hang off people, not companies: keep those whose person is still visible.
  affiliations.results = affiliations.results.filter((a) => visiblePeople.has(a.person_id as string));
  engagements.results = keep(engagements.results);
  const p = (profile.results[0] ?? null) as Record<string, string> | null;
  // Show the role part of LinkedIn headlines ("CRO @ Headway | ex-Bain" -> "CRO"); the card names the company.
  const coName = new Map(companies.results.map((c) => [c.id as string, c.name as string]));
  const personCo = new Map<string, string>();
  for (const x of positions.results) if (!personCo.has(x.person_id as string)) personCo.set(x.person_id as string, coName.get(x.company_id as string) ?? "");
  for (const x of people.results) {
    const co = personCo.get(x.id as string) ?? "";
    x.current_title = cleanTitle(x.current_title as string, co) || null;
    x.headline = cleanTitle(x.headline as string, co) || null;
  }
  for (const x of positions.results) x.title = cleanTitle(x.title as string, coName.get(x.company_id as string)) || null;
  return json({
    me: { ...me, resumeKey: undefined },
    isTeam: who!.isTeam,
    settings: { busyThreshold: threshold, refreshEveryDays: Number((await env.DB.prepare("SELECT value FROM setting WHERE key = 'refresh_every_days'").first<{ value: string }>())?.value ?? 30) },
    rolesRefreshedAt: (lastRun.results[0] as { finished_at?: string } | undefined)?.finished_at ?? null,
    companies: companies.results.map(companyOut),
    roles: roles.results.map(roleOut),
    people: people.results.map(personOut),
    positions: positions.results.map((x: Record<string, unknown>) => ({
      id: x.id, personId: x.person_id, companyId: x.company_id, title: x.title, relationship: x.relationship, kind: x.card_kind, sourceUrl: x.source_url, lastVerified: x.last_verified,
    })),
    affiliations: affiliations.results.map((a: Record<string, unknown>) => ({
      id: a.id, personId: a.person_id, type: a.type, club: a.club, eventName: a.event_name, eventDate: a.event_date, sourceUrl: a.source_url,
    })),
    busyPersonIds: busy.results.map((r: Record<string, unknown>) => r.person_id),
    companyReplies30: Object.fromEntries(replies.results.map((r: Record<string, unknown>) => [r.company_id, r.n])),
    peers: peers.results.map((r: Record<string, unknown>) => ({
      userId: r.id, name: [r.first_name, r.last_name].filter(Boolean).join(" "), program: r.program, classYear: r.class_year, employers: parse<string[]>(r.past_employers as string, []),
    })),
    profile: p ? profileOut(p) : null,
    saved: saved.results.map((s: Record<string, unknown>) => ({ id: s.id, companyId: s.company_id, stage: s.stage, dateSaved: s.date_saved, stageChanged: s.stage_changed, sortOrder: s.sort_order ?? null })),
    interactions: mine.results.map(interactionOut),
    interest: interest.results.map((i: Record<string, unknown>) => ({
      id: i.id, companyId: i.company_id, resumeName: i.resume_name, resumeSize: i.resume_size, consentToShare: !!i.consent, joined: i.joined, removed: i.removed,
    })),
    flags: flags.results.map(flagOut),
    contacts: contacts.results.map((c: Record<string, unknown>) => ({ personId: c.person_id, companyId: c.company_id, stage: c.stage ?? null, note: c.note ?? "", updatedAt: c.updated_at })),
    roleTracks: roleTracks.results.map((r: Record<string, unknown>) => ({ companyId: r.company_id, roleId: r.role_id, roleTitle: r.role_title, status: r.status, updatedAt: r.updated_at })),
    minRaisedMusd: minRaised,
    engagements: engagements.results.map((e: Record<string, unknown>) => ({
      id: e.id, companyId: e.company_id, type: e.type, title: e.title, academicYear: e.academic_year, eventDate: e.event_date,
      organizer: e.organizer, location: e.location, people: parse<string[]>(e.people as string, []), sourceUrl: e.source_url,
    })),
  });
});

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
function companyOut(c: Record<string, unknown>) {
  return {
    id: c.id, name: c.name, oneLiner: c.one_liner, hq: c.hq, sector: c.sector, stage: c.stage,
    lastRoundSize: num(c.last_round_size_musd), lastRoundDate: c.last_round_date,
    totalRaised: num(c.total_raised_musd), investors: c.investors, valuationB: num(c.valuation_busd), valuationEstimate: !!Number(c.valuation_estimate), stepUp: num(c.step_up), stepUpRounds: c.step_up_rounds ?? null, stepUpSource: c.step_up_source ?? null, priorValuationB: num(c.prior_valuation_busd),
    priorValuationDate: c.prior_valuation_date, valuationDate: c.valuation_date, valuationSourceUrl: c.valuation_source_url,
    priorRoundLabel: c.prior_round_label, priorRoundDate: c.prior_round_date, priorRoundSourceUrl: c.prior_round_source_url, headcountBand: c.headcount_band, headcountSourceUrl: c.headcount_source_url, headcountAsOf: c.headcount_as_of, totalRaisedSourceUrl: c.total_raised_source_url, sourceUrl: c.source_url, dataSource: c.data_source, lastVerified: c.last_verified,
    linkedinUrl: c.linkedin_url, cbsLookup: c.cbs_lookup, cbsPeopleFound: num(c.cbs_people_found), ats: c.ats, careersUrl: c.careers_page_url,
    openRolesTotal: num(c.open_roles_total), openNycBusinessRoles: num(c.open_nyc_business_roles), atsChecked: c.ats_checked, rolesRefreshedAt: c.roles_refreshed_at,
  };
}
function roleOut(r: Record<string, unknown>) {
  return {
    id: r.id, companyId: r.company_id, titleAsPosted: r.title_as_posted, functionId: r.function, jobType: r.job_type || "Full-time", seniority: r.seniority,
    location: r.location, payStated: r.pay_stated ?? "", payEvidence: r.pay_evidence, visaStated: r.visa_stated, visaEvidence: r.visa_evidence,
    postingUrl: r.posting_url, postedDate: r.posted_date, source: r.source, firstSeen: r.first_seen, lastVerified: r.last_verified,
  };
}
function personOut(p: Record<string, unknown>) {
  return {
    id: p.id, name: p.name, linkedinUrl: p.linkedin_url, headline: p.headline, cbsProgram: p.cbs_program, cbsClassYear: p.cbs_class_year,
    profileChecked: !!p.profile_checked, currentTitle: p.current_title, startMonth: p.start_month, location: p.location,
    pastEmployers: parse<string[]>(p.past_employers as string, []), functionId: p.function, source: p.source, sourceUrl: p.source_url, lastVerified: p.last_verified,
  };
}
function profileOut(p: Record<string, string>) {
  return {
    userId: p.user_id, program: p.program, classYear: p.class_year, targetFunctions: parse<string[]>(p.target_functions, []), jobTypes: parse<string[]>(p.job_types, []),
    sectors: parse<string[]>(p.sectors, []), needsVisa: !!Number(p.needs_visa), clubs: parse<string[]>(p.clubs, []), pastEmployers: parse<string[]>(p.past_employers, []),
    background: p.background, peerOptIn: !!Number(p.peer_opt_in),
  };
}
function interactionOut(i: Record<string, unknown>) {
  return { id: i.id, userId: i.user_id, personId: i.person_id, companyId: i.company_id, type: i.type, capturedVia: i.captured_via, date: i.date, followUpDue: i.follow_up_due, note: i.note };
}
function flagOut(f: Record<string, unknown>) {
  return { id: f.id, userId: f.user_id, targetType: f.target_type, targetId: f.target_id, field: f.field, note: f.note, status: f.status, created: f.created, resolved: f.resolved };
}

/* ---------- Student writes ---------- */
on("PUT", "/api/me", async ({ req, env, who }) => {
  const me = await userFor(env, who!.email);
  const b = (await req.json()) as { firstName?: string; lastName?: string };
  await env.DB.prepare("UPDATE app_user SET first_name = ?, last_name = ? WHERE id = ?").bind((b.firstName ?? "").trim(), (b.lastName ?? "").trim(), me.id).run();
  return json({ ok: true });
});

on("PUT", "/api/profile", async ({ req, env, who }) => {
  const me = await userFor(env, who!.email);
  const b = (await req.json()) as Record<string, unknown>;
  const arr = (v: unknown) => JSON.stringify(Array.isArray(v) ? v.map(String).slice(0, 50) : []);
  await env.DB.prepare(
    `INSERT INTO profile (user_id, program, class_year, target_functions, job_types, sectors, needs_visa, clubs, past_employers, background, peer_opt_in, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET program = excluded.program, class_year = excluded.class_year, target_functions = excluded.target_functions,
       job_types = excluded.job_types, sectors = excluded.sectors, needs_visa = excluded.needs_visa, clubs = excluded.clubs,
       past_employers = excluded.past_employers, background = excluded.background, peer_opt_in = excluded.peer_opt_in, updated_at = excluded.updated_at`
  ).bind(
    me.id, String(b.program ?? ""), String(b.classYear ?? ""), arr(b.targetFunctions), arr(b.jobTypes), arr(b.sectors), b.needsVisa ? 1 : 0,
    arr(b.clubs), arr(b.pastEmployers), String(b.background ?? "").slice(0, 4000), b.peerOptIn ? 1 : 0, nowIso()
  ).run();
  return json({ ok: true });
});

/**
 * Reads an uploaded resume for set-up and keeps the file privately (R2) so the student can reuse it on
 * interest lists. The student confirms the employers it finds; they can remove the file anytime.
 */
on("POST", "/api/profile/resume", async ({ req, env, who }) => {
  const me = await userFor(env, who!.email);
  const form = await req.formData();
  const file = form.get("resume");
  if (!file || typeof file === "string") return err(400, "Choose a PDF or Word file");
  const f = file as unknown as File;
  if (f.size > 5_000_000) return err(400, "Resume must be under 5 MB");
  try {
    const parsed = await parseResume(env, f);
    const key = `resumes/${me.id}/profile/${crypto.randomUUID()}-${f.name.replace(/[^\w.\- ]/g, "_")}`;
    await env.RESUMES.put(key, await f.arrayBuffer(), { httpMetadata: { contentType: f.type || "application/pdf" } });
    if (me.resumeKey) await env.RESUMES.delete(me.resumeKey);
    await env.DB.prepare("UPDATE app_user SET resume_key = ?, resume_name = ?, resume_size = ? WHERE id = ?").bind(key, f.name, f.size, me.id).run();
    return json({ ...parsed, stored: { name: f.name, size: f.size } });
  } catch (e) {
    return err(400, (e as Error).message);
  }
});
on("DELETE", "/api/profile/resume", async ({ env, who }) => {
  const me = await userFor(env, who!.email);
  if (me.resumeKey) await env.RESUMES.delete(me.resumeKey);
  await env.DB.prepare("UPDATE app_user SET resume_key = NULL, resume_name = NULL, resume_size = NULL WHERE id = ?").bind(me.id).run();
  return json({ ok: true });
});

on("POST", "/api/saved", async ({ req, env, who }) => {
  const me = await userFor(env, who!.email);
  const { companyId } = (await req.json()) as { companyId: string };
  const existing = await env.DB.prepare("SELECT id FROM saved WHERE user_id = ? AND company_id = ?").bind(me.id, companyId).first();
  if (existing) {
    await env.DB.prepare("DELETE FROM saved WHERE user_id = ? AND company_id = ?").bind(me.id, companyId).run();
    return json({ saved: false });
  }
  await env.DB.prepare("INSERT INTO saved (id, user_id, company_id, stage, date_saved, stage_changed) VALUES (?, ?, ?, 'Saved', ?, ?)").bind(uid("sv"), me.id, companyId, nowIso(), nowIso()).run();
  return json({ saved: true });
});

/** The student's own priority order for their pipeline: the full list of company ids, top first. */
on("PUT", "/api/saved-order", async ({ req, env, who }) => {
  const me = await userFor(env, who!.email);
  const { companyIds } = (await req.json()) as { companyIds: string[] };
  if (!Array.isArray(companyIds) || companyIds.length > 500) return err(400, "Send the list of company ids");
  await env.DB.batch(companyIds.map((id, i) => env.DB.prepare("UPDATE saved SET sort_order = ? WHERE user_id = ? AND company_id = ?").bind(i, me.id, id)));
  return json({ ok: true });
});

on("PUT", "/api/saved/:companyId", async ({ req, env, who, params }) => {
  const me = await userFor(env, who!.email);
  const { stage } = (await req.json()) as { stage: string };
  const r = await env.DB.prepare("UPDATE saved SET stage = ?, stage_changed = ? WHERE user_id = ? AND company_id = ?").bind(stage, nowIso(), me.id, params.companyId).run();
  if (!r.meta.changes)
    await env.DB.prepare("INSERT INTO saved (id, user_id, company_id, stage, date_saved, stage_changed) VALUES (?, ?, ?, ?, ?, ?)").bind(uid("sv"), me.id, params.companyId, stage, nowIso(), nowIso()).run();
  return json({ ok: true });
});

on("POST", "/api/interactions", async ({ req, env, who }) => {
  const me = await userFor(env, who!.email);
  const b = (await req.json()) as Record<string, string | null>;
  const id = uid("int");
  await env.DB.prepare(
    "INSERT INTO interaction (id, user_id, person_id, company_id, type, captured_via, date, follow_up_due, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).bind(id, me.id, b.personId, b.companyId, b.type, b.capturedVia ?? "Logged manually", b.date || nowIso(), b.followUpDue ?? null, b.note ?? "").run();
  return json({ id });
});
on("PUT", "/api/interactions/:id", async ({ req, env, who, params }) => {
  const me = await userFor(env, who!.email);
  const b = (await req.json()) as { followUpDue?: string | null; note?: string };
  await env.DB.prepare("UPDATE interaction SET follow_up_due = COALESCE(?, follow_up_due), note = COALESCE(?, note) WHERE id = ? AND user_id = ?")
    .bind(b.followUpDue ?? null, b.note ?? null, params.id, me.id).run();
  return json({ ok: true });
});

/* ---------- Pipeline table ---------- */
const CONTACT_STAGES = ["Reached out", "Has responded", "Chat scheduled"];
const ROLE_STATUSES = ["Interested", "Applied", "Interviewing", "Offer"];
on("PUT", "/api/contacts/:personId", async ({ req, env, who, params }) => {
  const me = await userFor(env, who!.email);
  const b = (await req.json()) as { companyId: string; stage?: string | null; note?: string };
  if (b.stage && !CONTACT_STAGES.includes(b.stage)) return err(400, "Unknown stage");
  const now = nowIso();
  await env.DB.prepare(
    `INSERT INTO contact (user_id, person_id, company_id, stage, note, updated_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, person_id) DO UPDATE SET
       stage = CASE WHEN ? THEN excluded.stage ELSE contact.stage END,
       note = CASE WHEN ? THEN excluded.note ELSE contact.note END,
       updated_at = excluded.updated_at`
  ).bind(me.id, params.personId, b.companyId, b.stage ?? null, b.note ?? "", now, b.stage !== undefined ? 1 : 0, b.note !== undefined ? 1 : 0).run();
  return json({ ok: true, updatedAt: now });
});
on("PUT", "/api/roletrack", async ({ req, env, who }) => {
  const me = await userFor(env, who!.email);
  const b = (await req.json()) as { companyId: string; roleId: string; roleTitle: string; status: string | null };
  if (!b.status) {
    await env.DB.prepare("DELETE FROM role_track WHERE user_id = ? AND role_id = ?").bind(me.id, b.roleId).run();
    return json({ ok: true });
  }
  if (!ROLE_STATUSES.includes(b.status)) return err(400, "Unknown status");
  await env.DB.prepare(
    `INSERT INTO role_track (user_id, company_id, role_id, role_title, status, updated_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, role_id) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`
  ).bind(me.id, b.companyId, b.roleId, b.roleTitle.slice(0, 200), b.status, nowIso()).run();
  return json({ ok: true });
});

on("DELETE", "/api/interactions/:id", async ({ env, who, params }) => {
  const me = await userFor(env, who!.email);
  await env.DB.prepare("DELETE FROM interaction WHERE id = ? AND user_id = ?").bind(params.id, me.id).run();
  return json({ ok: true });
});

on("POST", "/api/interest", async ({ req, env, who }) => {
  const me = await userFor(env, who!.email);
  const form = await req.formData();
  const companyId = String(form.get("companyId") ?? "");
  const consent = form.get("consent") === "true";
  const file = form.get("resume");
  const useStored = form.get("useStored") === "true";
  if (!companyId || !consent) return err(400, "Consent is required to join the interest list");
  let key: string | null = null, name = "", size = 0;
  if (useStored) {
    // Copy the resume on file, so removing it later from set-up doesn't empty a list the student already joined.
    if (!me.resumeKey) return err(400, "No resume on file. Upload one instead.");
    const obj = await env.RESUMES.get(me.resumeKey);
    if (!obj) return err(400, "Your resume on file couldn't be found. Upload it again.");
    key = `resumes/${me.id}/${companyId}/${crypto.randomUUID()}-${(me.resumeName ?? "resume.pdf").replace(/[^\w.\- ]/g, "_")}`;
    await env.RESUMES.put(key, await obj.arrayBuffer(), { httpMetadata: obj.httpMetadata });
    name = me.resumeName ?? "resume.pdf";
    size = me.resumeSize;
  } else if (file && typeof file !== "string") {
    const f = file as unknown as File;
    if (f.size > 5_000_000) return err(400, "Resume must be under 5 MB");
    key = `resumes/${me.id}/${companyId}/${crypto.randomUUID()}-${f.name.replace(/[^\w.\- ]/g, "_")}`;
    await env.RESUMES.put(key, await f.arrayBuffer(), { httpMetadata: { contentType: f.type || "application/pdf" } });
    name = f.name;
    size = f.size;
  }
  await env.DB.prepare("UPDATE interest SET removed = ? WHERE user_id = ? AND company_id = ? AND removed IS NULL").bind(nowIso(), me.id, companyId).run();
  await env.DB.prepare("INSERT INTO interest (id, user_id, company_id, resume_key, resume_name, resume_size, consent, joined) VALUES (?, ?, ?, ?, ?, ?, 1, ?)")
    .bind(uid("il"), me.id, companyId, key, name, size, nowIso()).run();
  return json({ ok: true });
});
on("DELETE", "/api/interest/:companyId", async ({ env, who, params }) => {
  const me = await userFor(env, who!.email);
  await env.DB.prepare("UPDATE interest SET removed = ? WHERE user_id = ? AND company_id = ? AND removed IS NULL").bind(nowIso(), me.id, params.companyId).run();
  return json({ ok: true });
});

on("POST", "/api/flags", async ({ req, env, who }) => {
  const me = await userFor(env, who!.email);
  const b = (await req.json()) as Record<string, string>;
  await env.DB.prepare("INSERT INTO flag (id, user_id, target_type, target_id, field, note, status, created) VALUES (?, ?, ?, ?, ?, ?, 'Open', ?)")
    .bind(uid("fl"), me.id, b.targetType, b.targetId, b.field, b.note ?? "", nowIso()).run();
  return json({ ok: true });
});

on("POST", "/api/events", async ({ req, env, who }) => {
  const me = await userFor(env, who!.email);
  const b = (await req.json()) as { type: string; personId?: string; companyId?: string };
  const TYPES = ["draft_opened", "draft_copied", "company_viewed", "linkedin_opened"];
  if (!TYPES.includes(b.type)) return err(400, "Unknown event");
  await env.DB.prepare("INSERT INTO usage_event (id, user_id, type, person_id, company_id, at) VALUES (?, ?, ?, ?, ?, ?)").bind(uid("ev"), me.id, b.type, b.personId ?? null, b.companyId ?? null, nowIso()).run();
  return json({ ok: true });
});

/* ---------- Removal requests. The public page (remove/worker.ts) runs outside Access; this path serves local development ---------- */
on("POST", "/api/removal", async ({ req, env }) => {
  const b = (await req.json()) as Record<string, string>;
  if (!b.name?.trim()) return err(400, "Please give your name");
  const person = b.linkedinUrl
    ? await env.DB.prepare("SELECT id FROM person WHERE lower(rtrim(linkedin_url, '/')) = lower(rtrim(?, '/'))").bind(b.linkedinUrl.trim()).first<{ id: string }>()
    : await env.DB.prepare("SELECT id FROM person WHERE lower(name) = lower(?)").bind(b.name.trim()).first<{ id: string }>();
  await env.DB.prepare("INSERT INTO removal_request (id, name, linkedin_url, contact_email, note, person_id, status, created) VALUES (?, ?, ?, ?, ?, ?, 'Open', ?)")
    .bind(uid("rm"), b.name.trim(), b.linkedinUrl ?? null, b.contactEmail ?? null, b.note ?? null, person?.id ?? null, nowIso()).run();
  // Hide right away when we can match the person; the team confirms within 48 hours.
  if (person) await env.DB.prepare("UPDATE person SET opted_out = 1, opted_out_at = ? WHERE id = ?").bind(nowIso(), person.id).run();
  return json({ ok: true, hidden: !!person });
}, "public");

/* ---------- CMC view: aggregates only, no student names ---------- */
on("GET", "/api/cmc", async ({ env }) => {
  const threshold = Number((await env.DB.prepare("SELECT value FROM setting WHERE key = 'busy_threshold'").first<{ value: string }>())?.value ?? 5);
  const week = new Date(Date.now() - 7 * 864e5).toISOString();
  const month = new Date(Date.now() - 30 * 864e5).toISOString();
  const ninety = new Date(Date.now() - 90 * 864e5).toISOString();
  const minRaised = await minRaisedMusd(env);
  const totalCompanies = (await env.DB.prepare("SELECT COUNT(*) AS n FROM company WHERE hidden = 0").first<{ n: number }>())?.n ?? 0;
  const refreshEveryDays = Number((await env.DB.prepare("SELECT value FROM setting WHERE key = 'refresh_every_days'").first<{ value: string }>())?.value ?? 30);
  const lastRefresh = (await env.DB.prepare("SELECT finished_at FROM refresh_run WHERE kind = 'roles' AND finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1").first<{ finished_at: string }>())?.finished_at ?? null;
  const demo = (await env.DB.prepare("SELECT COUNT(*) AS n FROM app_user WHERE id LIKE 'demo-%'").first<{ n: number }>())?.n ?? 0;
  const [perCompany, tied, busy, students] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(
      `SELECT c.id, c.name, c.stage, c.open_nyc_business_roles AS roles,
        (SELECT COUNT(*) FROM saved s WHERE s.company_id = c.id) AS saves,
        (SELECT COUNT(*) FROM interest i WHERE i.company_id = c.id AND i.removed IS NULL) AS interest,
        (SELECT COUNT(*) FROM interaction x WHERE x.company_id = c.id AND x.type = 'Message sent' AND x.date >= ?) AS messages7,
        (SELECT COUNT(*) FROM interaction x WHERE x.company_id = c.id AND x.type = 'Reply' AND x.date >= ?) AS replies30,
        (SELECT MAX(date) FROM interaction x WHERE x.company_id = c.id) AS last_outreach,
        (SELECT COUNT(DISTINCT t.user_id) FROM role_track t WHERE t.company_id = c.id AND t.status != 'Interested') AS applied,
        (SELECT COUNT(DISTINCT e.user_id) FROM usage_event e WHERE e.company_id = c.id AND e.type IN ('company_viewed','linkedin_opened') AND e.at >= ?) AS viewed30,
        (SELECT COUNT(*) FROM position p JOIN person pe ON pe.id = p.person_id WHERE p.company_id = c.id AND p.card_kind IN ('cbs','speaker') AND pe.opted_out = 0) AS ties,
        (SELECT COUNT(*) FROM position p JOIN person pe ON pe.id = p.person_id WHERE p.company_id = c.id AND p.card_kind = 'cbs' AND pe.opted_out = 0) AS cbs,
        (SELECT COUNT(*) FROM position p JOIN person pe ON pe.id = p.person_id WHERE p.company_id = c.id AND p.card_kind = 'speaker' AND pe.opted_out = 0) AS speakers
       FROM company c WHERE c.hidden = 0 AND (c.total_raised_musd IS NULL OR c.total_raised_musd >= ?)`
    ).bind(week, month, month, minRaised),
    env.DB.prepare("SELECT COUNT(DISTINCT p.company_id) AS n FROM position p JOIN person pe ON pe.id = p.person_id JOIN company co ON co.id = p.company_id WHERE p.card_kind IN ('cbs','speaker') AND pe.opted_out = 0 AND co.hidden = 0 AND (co.total_raised_musd IS NULL OR co.total_raised_musd >= ?)").bind(minRaised),
    env.DB.prepare("SELECT COUNT(*) AS n FROM (SELECT person_id FROM interaction WHERE type = 'Message sent' AND date >= ? GROUP BY person_id HAVING COUNT(*) >= ?)").bind(week, threshold),
    env.DB.prepare("SELECT COUNT(*) AS n FROM profile"),
  ]);
  const rows = perCompany.results as Record<string, number | string | null>[];
  return json({
    threshold,
    minRaisedMusd: minRaised,
    totalCompanies,
    refreshEveryDays,
    lastRefresh,
    companies: rows.length,
    companiesWithTies: (tied.results[0] as { n: number }).n,
    busyContacts: (busy.results[0] as { n: number }).n,
    studentsSetUp: (students.results[0] as { n: number }).n,
    noOutreach90: rows.filter((r) => !r.last_outreach || String(r.last_outreach) < ninety).length,
    demoStudents: demo,
    rows,
  });
});

/* ---------- Product team ---------- */
on("GET", "/api/team/overview", async ({ env }) => {
  const [flags, removals, runs, speakers, imports, funnel, freshness, hiddenCos, speakerTies] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare("SELECT * FROM flag ORDER BY created DESC LIMIT 200"),
    env.DB.prepare("SELECT r.*, p.name AS person_name FROM removal_request r LEFT JOIN person p ON p.id = r.person_id ORDER BY created DESC"),
    env.DB.prepare("SELECT * FROM refresh_run ORDER BY started_at DESC LIMIT 10"),
    env.DB.prepare("SELECT * FROM speaker_candidate ORDER BY CASE decision WHEN 'review' THEN 0 WHEN 'add_company' THEN 1 WHEN 'approved' THEN 2 ELSE 3 END, event_date DESC"),
    env.DB.prepare("SELECT * FROM import_run ORDER BY at DESC LIMIT 5"),
    // Real students only: simulated demo students (ids "demo-…") never count toward the metrics.
    env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM app_user WHERE id NOT LIKE 'demo-%') AS signed_in, (SELECT COUNT(*) FROM profile WHERE user_id NOT LIKE 'demo-%') AS set_up,
        (SELECT COUNT(DISTINCT user_id) FROM saved WHERE user_id NOT LIKE 'demo-%') AS saved_one,
        (SELECT COUNT(DISTINCT user_id) FROM usage_event WHERE type = 'draft_opened' AND user_id NOT LIKE 'demo-%') AS drafted,
        (SELECT COUNT(DISTINCT user_id) FROM interaction WHERE type = 'Message sent' AND user_id NOT LIKE 'demo-%') AS sent_any,
        (SELECT COUNT(*) FROM interaction WHERE type = 'Message sent' AND user_id NOT LIKE 'demo-%') AS sent,
        (SELECT COUNT(*) FROM interaction WHERE type = 'Reply' AND user_id NOT LIKE 'demo-%') AS replies,
        (SELECT COUNT(*) FROM interaction WHERE type = 'Coffee chat' AND user_id NOT LIKE 'demo-%') AS chats,
        (SELECT COUNT(*) FROM interest WHERE removed IS NULL AND user_id NOT LIKE 'demo-%') AS interest,
        (SELECT COUNT(DISTINCT user_id) FROM interaction WHERE date >= ? AND user_id NOT LIKE 'demo-%') AS weekly_active`
    ).bind(new Date(Date.now() - 7 * 864e5).toISOString()),
    env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM role WHERE business = 1 AND closed_at IS NULL) AS open_roles,
        (SELECT COUNT(*) FROM role WHERE business = 1 AND closed_at IS NULL AND last_verified < date('now','-14 days')) AS unverified_roles,
        (SELECT COUNT(*) FROM role WHERE closed_at IS NOT NULL) AS closed_roles,
        (SELECT MIN(last_verified) FROM company) AS oldest_company, (SELECT COUNT(*) FROM person WHERE opted_out = 1) AS opted_out,
        (SELECT COUNT(*) FROM title_class WHERE source = 'ai') AS ai_titles, (SELECT COUNT(*) FROM title_class) AS titles`
    ),
    env.DB.prepare("SELECT id, name, stage, one_liner FROM company WHERE hidden = 1 ORDER BY name"),
    // Every speaker tie, live or taken down, whether it came from the review queue or the curated list.
    env.DB.prepare(
      `SELECT p.id AS person_id, p.name, p.current_title, x.id AS position_id, x.company_id, c.name AS company_name, x.card_kind,
        (SELECT a.event_name FROM affiliation a WHERE a.person_id = p.id ORDER BY a.event_date DESC LIMIT 1) AS event_name,
        (SELECT a.event_date FROM affiliation a WHERE a.person_id = p.id ORDER BY a.event_date DESC LIMIT 1) AS event_date,
        (SELECT a.club FROM affiliation a WHERE a.person_id = p.id ORDER BY a.event_date DESC LIMIT 1) AS club
       FROM position x JOIN person p ON p.id = x.person_id LEFT JOIN company c ON c.id = x.company_id
       WHERE x.relationship = 'Speaker at a CBS event' OR x.card_kind = 'speaker' ORDER BY event_date DESC`
    ),
  ]);
  return json({
    flags: flags.results.map(flagOut),
    removals: removals.results,
    runs: runs.results.map((r: Record<string, unknown>) => ({ ...r, summary: parse(r.summary as string, null) })),
    speakers: speakers.results,
    imports: imports.results.map((r: Record<string, unknown>) => ({ ...r, summary: parse(r.summary as string, null) })),
    funnel: funnel.results[0],
    freshness: freshness.results[0],
    hiddenCompanies: hiddenCos.results,
    speakerTies: speakerTies.results,
  });
}, "team");

on("PUT", "/api/team/flags/:id", async ({ req, env, params }) => {
  const { status } = (await req.json()) as { status: string };
  await env.DB.prepare("UPDATE flag SET status = ?, resolved = ? WHERE id = ?").bind(status, status === "Open" ? null : today(), params.id).run();
  return json({ ok: true });
}, "team");

on("PUT", "/api/team/removals/:id", async ({ req, env, params }) => {
  const { action, personId } = (await req.json()) as { action: "hide" | "reject"; personId?: string };
  const r = await env.DB.prepare("SELECT * FROM removal_request WHERE id = ?").bind(params.id).first<Record<string, string>>();
  if (!r) return err(404, "Not found");
  const pid = personId || r.person_id;
  if (action === "hide" && pid) await env.DB.prepare("UPDATE person SET opted_out = 1, opted_out_at = COALESCE(opted_out_at, ?) WHERE id = ?").bind(nowIso(), pid).run();
  if (action === "reject" && r.person_id) await env.DB.prepare("UPDATE person SET opted_out = 0, opted_out_at = NULL WHERE id = ?").bind(r.person_id).run();
  await env.DB.prepare("UPDATE removal_request SET status = ?, person_id = COALESCE(?, person_id), resolved = ? WHERE id = ?").bind(action === "hide" ? "Done" : "Rejected", pid ?? null, today(), params.id).run();
  return json({ ok: true });
}, "team");

on("POST", "/api/team/refresh-roles", async ({ req, env }) => {
  const body = (await req.json().catch(() => ({}))) as { companyIds?: string[] };
  return json(await refreshRoles(env, body.companyIds));
}, "team");

on("POST", "/api/team/import-events", async ({ env }) => json(await importSpeakerCandidates(env)), "team");

on("PUT", "/api/team/speakers/:id", async ({ req, env, params }) => {
  const b = (await req.json()) as { decision?: string; speakerName?: string; speakerTitle?: string; companyId?: string | null; eventTitle?: string; eventDate?: string };
  const before = await env.DB.prepare("SELECT * FROM speaker_candidate WHERE id = ?").bind(params.id).first<Record<string, string>>();
  if (!before) return err(404, "No such speaker");
  if (b.decision && !["review", "add_company", "approved", "reject"].includes(b.decision)) return err(400, "Unknown decision");
  if (b.decision === "approved" && before.decision !== "approved" && !b.companyId && !before.company_id) return err(400, "Link this speaker to a company in Bridge first");
  if (b.eventDate?.trim() && !/^\d{4}-\d{2}(-\d{2})?$/.test(b.eventDate.trim())) return err(400, "Use a date like 2026-12-08");
  // Edits first: name, title, event, and the directory company this speaker belongs to.
  if (b.companyId) {
    const co = await env.DB.prepare("SELECT name FROM company WHERE id = ?").bind(b.companyId).first<{ name: string }>();
    if (!co) return err(400, "No such company");
    await env.DB.prepare("UPDATE speaker_candidate SET company_id = ?, company_name = ? WHERE id = ?").bind(b.companyId, co.name, params.id).run();
  }
  const edits: [keyof typeof b, string][] = [["speakerName", "speaker_name"], ["speakerTitle", "speaker_title"], ["eventTitle", "event_title"], ["eventDate", "event_date"]];
  const set = edits.filter(([k]) => typeof b[k] === "string" && (b[k] as string).trim());
  if (set.length)
    await env.DB.prepare(`UPDATE speaker_candidate SET ${set.map(([, c]) => `${c} = ?`).join(", ")} WHERE id = ?`).bind(...set.map(([k]) => (b[k] as string).trim()), params.id).run();
  const decision = b.decision ?? before.decision;
  if (b.decision) await env.DB.prepare("UPDATE speaker_candidate SET decision = ? WHERE id = ?").bind(decision, params.id).run();
  const s = await env.DB.prepare("SELECT * FROM speaker_candidate WHERE id = ?").bind(params.id).first<Record<string, string>>();
  const pidOf = (id: string) => `S-${id.slice(0, 12)}`;
  // Taking an approved speaker down hides the tie everywhere; nothing is deleted, so it can be approved again.
  if (s && before.decision === "approved" && decision !== "approved") {
    await env.DB.prepare("UPDATE position SET card_kind = 'hidden' WHERE id = ?").bind(`X-${pidOf(s.id)}`).run();
  }
  // Edits to an approved speaker flow through to the live card.
  if (s && decision === "approved" && before.decision === "approved") {
    const pid = pidOf(s.id);
    await env.DB.batch<Record<string, unknown>>([
      env.DB.prepare("UPDATE person SET name = ?, current_title = ?, headline = ? WHERE id = ?").bind(s.speaker_name, s.speaker_title, `${s.speaker_title} at ${s.company_name}`, pid),
      env.DB.prepare("UPDATE position SET title = ?, company_id = ?, card_kind = 'speaker' WHERE id = ?").bind(s.speaker_title, s.company_id, `X-${pid}`),
      env.DB.prepare("UPDATE affiliation SET event_name = ?, event_date = ?, club = ? WHERE id = ?").bind(s.event_title, s.event_date, s.club, `A-${pid}`),
    ]);
  }
  // Approving a speaker at a directory company creates the person, position and affiliation.
  if (s && decision === "approved" && before.decision !== "approved") {
    const pid = `S-${s.id.slice(0, 12)}`;
    const source = s.event_id && /^\d+$/.test(s.event_id) ? `https://groups.gsb.columbia.edu/rsvp?id=${s.event_id}` : null;
    await env.DB.batch<Record<string, unknown>>([
      env.DB.prepare(
        `INSERT INTO person (id, name, headline, current_title, function, source, source_url, last_verified) VALUES (?, ?, ?, ?, NULL, 'CBS event listing', ?, ?) ON CONFLICT(id) DO NOTHING`
      ).bind(pid, s.speaker_name, `${s.speaker_title} at ${s.company_name}`, s.speaker_title, source, verifiedOn(s.event_date)),
      env.DB.prepare(
        `INSERT INTO position (id, person_id, company_id, title, relationship, current, card_kind, source_url, last_verified) VALUES (?, ?, ?, ?, 'Speaker at a CBS event', 1, 'speaker', ?, ?) ON CONFLICT(id) DO NOTHING`
      ).bind(`X-${pid}`, pid, s.company_id, s.speaker_title, source, verifiedOn(s.event_date)),
      env.DB.prepare("UPDATE position SET card_kind = 'speaker', company_id = ?, title = ? WHERE id = ?").bind(s.company_id, s.speaker_title, `X-${pid}`),
      env.DB.prepare(
        `INSERT INTO affiliation (id, person_id, type, club, event_name, event_date, source_url, status) VALUES (?, ?, 'Club event speaker', ?, ?, ?, ?, 'approved') ON CONFLICT(id) DO NOTHING`
      ).bind(`A-${pid}`, pid, s.club, s.event_title, s.event_date, source),
    ]);
  }
  return json({ ok: true });
}, "team");

/** A live speaker tie (curated or approved from the queue): edit the name, title or event, or take it down and restore it. */
on("PUT", "/api/team/speaker-ties/:personId", async ({ req, env, params }) => {
  const b = (await req.json()) as { name?: string; title?: string; eventName?: string; eventDate?: string; hidden?: boolean };
  const pos = await env.DB.prepare("SELECT id FROM position WHERE person_id = ? AND (relationship = 'Speaker at a CBS event' OR card_kind = 'speaker')").bind(params.personId).first<{ id: string }>();
  if (!pos) return err(404, "No such speaker tie");
  const stmts: D1PreparedStatement[] = [];
  if (b.name?.trim()) stmts.push(env.DB.prepare("UPDATE person SET name = ? WHERE id = ?").bind(b.name.trim(), params.personId));
  if (b.title?.trim()) stmts.push(env.DB.prepare("UPDATE person SET current_title = ? WHERE id = ?").bind(b.title.trim(), params.personId), env.DB.prepare("UPDATE position SET title = ? WHERE id = ?").bind(b.title.trim(), pos.id));
  if (b.eventName?.trim() || b.eventDate?.trim()) {
    const a = await env.DB.prepare("SELECT id FROM affiliation WHERE person_id = ? ORDER BY event_date DESC LIMIT 1").bind(params.personId).first<{ id: string }>();
    if (a) {
      if (b.eventName?.trim()) stmts.push(env.DB.prepare("UPDATE affiliation SET event_name = ? WHERE id = ?").bind(b.eventName.trim(), a.id));
      if (b.eventDate?.trim()) {
        if (!/^\d{4}-\d{2}(-\d{2})?$/.test(b.eventDate.trim())) return err(400, "Use a date like 2026-12-08");
        stmts.push(env.DB.prepare("UPDATE affiliation SET event_date = ? WHERE id = ?").bind(b.eventDate.trim(), a.id));
      }
    }
  }
  if (typeof b.hidden === "boolean") stmts.push(env.DB.prepare("UPDATE position SET card_kind = ? WHERE id = ?").bind(b.hidden ? "hidden" : "speaker", pos.id));
  if (!stmts.length) return err(400, "Nothing to update");
  await env.DB.batch(stmts);
  return json({ ok: true });
}, "team");

on("POST", "/api/team/demo-activity", async ({ req, env }) => {
  const { action } = (await req.json()) as { action: "seed" | "clear" };
  return json(action === "clear" ? await clearDemoActivity(env) : await seedDemoActivity(env));
}, "team");

/** CMC settings: the busy threshold, the companies' inclusion bar (total raised), and how often data refreshes. */
on("PUT", "/api/team/settings", async ({ req, env }) => {
  const b = (await req.json()) as { busyThreshold?: number; minRaisedMusd?: number; refreshEveryDays?: number };
  const put = (key: string, v: number) => env.DB.prepare("INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(key, String(v)).run();
  const out: Record<string, number> = {};
  if (b.busyThreshold !== undefined) await put("busy_threshold", (out.busyThreshold = Math.max(1, Math.min(50, Math.round(Number(b.busyThreshold) || 5)))));
  if (b.minRaisedMusd !== undefined) await put("min_raised_musd", (out.minRaisedMusd = Math.max(0, Math.min(100000, Math.round(Number(b.minRaisedMusd) || 0)))));
  if (b.refreshEveryDays !== undefined) await put("refresh_every_days", (out.refreshEveryDays = [1, 7, 14, 30].includes(Number(b.refreshEveryDays)) ? Number(b.refreshEveryDays) : 30));
  return json(out);
}, "team");

/** Job-board API from a careers page URL (Greenhouse, Ashby, Lever); null when it's another kind of page. */
function boardFromUrl(url: string): { ats: string; token: string; api: string } | null {
  const gh = url.match(/(?:boards|job-boards)\.greenhouse\.io\/([\w-]+)/i);
  if (gh) return { ats: "greenhouse", token: gh[1], api: `https://boards-api.greenhouse.io/v1/boards/${gh[1]}/jobs?content=true` };
  const ab = url.match(/jobs\.ashbyhq\.com\/([\w.-]+)/i);
  if (ab) return { ats: "ashby", token: ab[1], api: `https://api.ashbyhq.com/posting-api/job-board/${ab[1]}?includeCompensation=true` };
  const lv = url.match(/jobs\.lever\.co\/([\w.-]+)/i);
  if (lv) return { ats: "lever", token: lv[1], api: `https://api.lever.co/v0/postings/${lv[1]}?mode=json` };
  return null;
}

/** CMC adds a company by hand. Funding needs a source; a Greenhouse, Ashby or Lever careers link turns on live roles. */
on("POST", "/api/team/companies", async ({ req, env, exec }) => {
  const b = (await req.json()) as Record<string, string | number | null>;
  const name = String(b.name ?? "").trim();
  if (!name) return err(400, "Company name is required");
  if (await env.DB.prepare("SELECT 1 FROM company WHERE lower(name) = lower(?)").bind(name).first()) return err(400, `${name} is already in Bridge`);
  const raised = b.totalRaised === null || b.totalRaised === "" || b.totalRaised === undefined ? null : Number(b.totalRaised);
  if (raised !== null && !String(b.sourceUrl ?? "").trim()) return err(400, "Add a source link for the funding figures");
  const ids = (await env.DB.prepare("SELECT id FROM company").all<{ id: string }>()).results.map((r) => Number(r.id.match(/^C(\d+)$/)?.[1] ?? 0));
  const id = `C${String(Math.max(0, ...ids) + 1).padStart(3, "0")}`;
  const careers = String(b.careersUrl ?? "").trim() || null;
  const board = careers ? boardFromUrl(careers) : null;
  const n = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
  const s = (v: unknown) => (v === null || v === undefined || String(v).trim() === "" ? null : String(v).trim());
  await env.DB.prepare(
    `INSERT INTO company (id, name, one_liner, hq, sector, stage, last_round_size_musd, last_round_date, total_raised_musd, source_url, data_source, last_verified,
       linkedin_url, ats, ats_token, ats_api_url, ats_confidence, careers_page_url, ats_checked)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(id, name, s(b.oneLiner), s(b.hq) ?? "New York, NY", s(b.sector), s(b.stage), n(b.lastRoundSize), s(b.lastRoundDate), raised, s(b.sourceUrl), "Added by the CMC", nowIso().slice(0, 10),
    s(b.linkedinUrl), board?.ats ?? null, board?.token ?? null, board?.api ?? null, board ? "checked" : null, careers, board ? nowIso().slice(0, 10) : null).run();
  // Pull its roles right away rather than waiting for the next scheduled refresh.
  if (board) exec.waitUntil(refreshRoles(env, [id]).catch((e) => console.error("refresh after add", e)));
  return json({ id, jobBoard: board?.ats ?? null });
}, "team");

/** Download any table as CSV in the upload format (edit in Excel or Sheets, then upload). */
on("GET", "/api/team/export/:table", async ({ env, params }) => {
  const t = (await exportTables(env)) as Record<string, Row[]>;
  const rows = t[params.table];
  if (!rows) return err(404, "Unknown table");
  return new Response(csvOf(rows), { headers: { "Content-Type": "text/csv", "Content-Disposition": `attachment; filename="${params.table}.csv"` } });
}, "team");

/**
 * Data upload: the CMC (or the team) uploads any of the CSVs. Tables left out are kept as they are.
 * Everything is checked against the data rules first; dryRun shows what would change.
 */
on("POST", "/api/team/import", async ({ req, env, who, url }) => {
  const form = await req.formData();
  const read = async (k: string): Promise<Row[] | undefined> => {
    const f = form.get(k);
    if (!f || typeof f === "string") return undefined;
    return parseCsv(await (f as unknown as File).text());
  };
  const current = await exportTables(env);
  const uploaded = { Company: await read("Company"), Person: await read("Person"), Position: await read("Position"), Role: await read("Role"), Affiliation: await read("Affiliation"), Engagement: await read("Engagement") };
  if (!Object.values(uploaded).some(Boolean)) return err(400, "Choose at least one CSV file");
  const input = {
    Company: uploaded.Company ?? current.Company,
    Person: uploaded.Person ?? current.Person,
    Position: uploaded.Position ?? current.Position,
    Role: uploaded.Role,
    Affiliation: uploaded.Affiliation ?? current.Affiliation,
    Engagement: uploaded.Engagement ?? current.Engagement,
  };
  const { bundle, report } = buildBundle(input);
  const have = (rows: Row[], key: string) => new Set(rows.map((r) => r[key]));
  const diff = (before: Set<string>, next: { id: string }[]) => ({
    added: next.filter((x) => !before.has(x.id)).length,
    kept: next.filter((x) => before.has(x.id)).length,
    removed: [...before].filter((id) => !next.some((x) => x.id === id)).length,
  });
  const changes: Record<string, { added: number; kept: number; removed: number }> = {
    companies: diff(have(current.Company, "company_id"), bundle.companies),
    people: diff(have(current.Person, "person_id"), bundle.people),
    positions: diff(have(current.Position, "position_id"), bundle.positions),
  };
  if (bundle.engagements) changes.cbs_events = diff(have(current.Engagement, "engagement_id"), bundle.engagements);
  const files = Object.entries(uploaded).filter(([, v]) => v).map(([k]) => k);
  if (!report.ok || url.searchParams.get("dryRun") === "1") return json({ report, changes, files, applied: false });
  await env.DB.batch(bundleToSql(bundle, { replaceRoles: !!uploaded.Role }).map((q) => env.DB.prepare(q)));
  await env.DB.prepare("INSERT INTO import_run (id, by_email, at, summary) VALUES (?, ?, ?, ?)").bind(uid("imp"), who!.email, nowIso(), JSON.stringify({ files, counts: report.counts, changes })).run();
  return json({ report, changes, files, applied: true });
}, "team");

/** Quick edits from the CMC view: a company's name, description, stage, careers page. */
on("PUT", "/api/team/companies/:id", async ({ req, env, params }) => {
  const b = (await req.json()) as Record<string, string>;
  const fields: [string, string][] = [["name", "name"], ["oneLiner", "one_liner"], ["stage", "stage"], ["careersUrl", "careers_page_url"], ["sector", "sector"], ["hq", "hq"], ["linkedinUrl", "linkedin_url"]];
  const sets = fields.filter(([k]) => typeof b[k] === "string");
  const hidden = typeof (b as Record<string, unknown>).hidden === "boolean" ? ((b as Record<string, unknown>).hidden ? 1 : 0) : null;
  if (!sets.length && hidden === null) return err(400, "Nothing to update");
  if (sets.some(([k]) => k === "name") && !b.name.trim()) return err(400, "A company needs a name");
  const cols = [...sets.map(([, col]) => `${col} = ?`), ...(hidden === null ? [] : ["hidden = ?"])];
  const vals = [...sets.map(([k]) => b[k].trim() || null), ...(hidden === null ? [] : [hidden])];
  const res = await env.DB.prepare(`UPDATE company SET ${cols.join(", ")}${sets.length ? ", last_verified = ?" : ""} WHERE id = ?`)
    .bind(...vals, ...(sets.length ? [today()] : []), params.id)
    .run();
  if (!res.meta.changes) return err(404, "No such company");
  return json({ ok: true });
}, "team");

on("GET", "/api/team/interest/:companyId", async ({ env, params }) => {
  const rows = (await env.DB.prepare(
    `SELECT u.first_name, u.last_name, u.email, pr.program, pr.class_year, i.resume_name, i.resume_key, i.joined
     FROM interest i JOIN app_user u ON u.id = i.user_id LEFT JOIN profile pr ON pr.user_id = u.id
     WHERE i.company_id = ? AND i.removed IS NULL AND i.consent = 1 ORDER BY i.joined`
  ).bind(params.companyId).all<Record<string, string>>()).results;
  const esc = (v: string) => (/[",\n]/.test(v ?? "") ? `"${String(v).replace(/"/g, '""')}"` : v ?? "");
  const csv = ["first_name,last_name,email,program,class_year,resume,joined", ...rows.map((r) =>
    [r.first_name, r.last_name, r.email, r.program, r.class_year, r.resume_key ? `/api/team/resume?key=${encodeURIComponent(r.resume_key)}` : r.resume_name, r.joined].map(esc).join(",")
  )].join("\n");
  return new Response(csv, { headers: { "Content-Type": "text/csv", "Content-Disposition": `attachment; filename="interest-${params.companyId}.csv"` } });
}, "team");

on("GET", "/api/team/resume", async ({ env, url }) => {
  const key = url.searchParams.get("key") ?? "";
  const obj = key.startsWith("resumes/") ? await env.RESUMES.get(key) : null;
  if (!obj) return err(404, "Not found");
  return new Response(obj.body, { headers: { "Content-Type": obj.httpMetadata?.contentType ?? "application/pdf" } });
}, "team");
