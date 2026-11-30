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
import type { Env } from "./env";

type Ctx = { req: Request; env: Env; url: URL; who: Identity | null; params: Record<string, string>; exec: ExecutionContext };
type Handler = (c: Ctx) => Promise<Response>;

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });
const err = (status: number, message: string) => json({ error: message }, status);
const nowIso = () => new Date().toISOString();
const today = () => nowIso().slice(0, 10);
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
  async scheduled(_event: ScheduledController, env: Env, exec: ExecutionContext) {
    exec.waitUntil(refreshRoles(env).then((s) => console.log("Weekly roles refresh", JSON.stringify(s))));
  },
} satisfies ExportedHandler<Env>;

/* ---------- Session ---------- */
async function userFor(env: Env, email: string) {
  let u = await env.DB.prepare("SELECT * FROM app_user WHERE email = ?").bind(email).first<Record<string, string>>();
  if (!u) {
    const id = uid("u");
    await env.DB.prepare("INSERT INTO app_user (id, email, created_at) VALUES (?, ?, ?)").bind(id, email, nowIso()).run();
    u = { id, email, first_name: "", last_name: "", created_at: nowIso() };
  }
  return { id: u.id, email: u.email, firstName: u.first_name, lastName: u.last_name, createdAt: u.created_at };
}

on("GET", "/api/session", async ({ env, who }) => {
  if (!who) return json({ user: null, authMode: env.AUTH_MODE });
  const user = await userFor(env, who.email);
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
  const [companies, roles, people, positions, affiliations, busy, replies, peers, profile, saved, mine, interest, flags, lastRun, engagements] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare("SELECT * FROM company ORDER BY name"),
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
  ]);
  const p = (profile.results[0] ?? null) as Record<string, string> | null;
  return json({
    me,
    isTeam: who!.isTeam,
    settings: { busyThreshold: threshold },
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
    saved: saved.results.map((s: Record<string, unknown>) => ({ id: s.id, companyId: s.company_id, stage: s.stage, dateSaved: s.date_saved, stageChanged: s.stage_changed })),
    interactions: mine.results.map(interactionOut),
    interest: interest.results.map((i: Record<string, unknown>) => ({
      id: i.id, companyId: i.company_id, resumeName: i.resume_name, resumeSize: i.resume_size, consentToShare: !!i.consent, joined: i.joined, removed: i.removed,
    })),
    flags: flags.results.map(flagOut),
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
    lastRoundSize: num(c.last_round_size_musd), lastRoundDate: c.last_round_date, priorRoundSize: num(c.prior_round_size_musd),
    totalRaised: num(c.total_raised_musd), investors: c.investors, valuationB: num(c.valuation_busd), priorValuationB: num(c.prior_valuation_busd),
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

/** Reads an uploaded resume for set-up. Nothing is stored here; the student confirms what to keep. */
on("POST", "/api/profile/resume", async ({ req, env }) => {
  const form = await req.formData();
  const file = form.get("resume");
  if (!file || typeof file === "string") return err(400, "Choose a PDF or Word file");
  try {
    return json(await parseResume(env, file as unknown as File));
  } catch (e) {
    return err(400, (e as Error).message);
  }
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
  if (!companyId || !consent) return err(400, "Consent is required to join the interest list");
  let key: string | null = null, name = "", size = 0;
  if (file && typeof file !== "string") {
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
  const b = (await req.json()) as { type: string; personId?: string };
  await env.DB.prepare("INSERT INTO usage_event (id, user_id, type, person_id, at) VALUES (?, ?, ?, ?, ?)").bind(uid("ev"), me.id, b.type, b.personId ?? null, nowIso()).run();
  return json({ ok: true });
});

/* ---------- Removal requests: open to anyone listed (Access bypass on /remove and this path) ---------- */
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
  const demo = (await env.DB.prepare("SELECT COUNT(*) AS n FROM app_user WHERE id LIKE 'demo-%'").first<{ n: number }>())?.n ?? 0;
  const [perCompany, tied, busy, students] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(
      `SELECT c.id, c.name, c.stage, c.open_nyc_business_roles AS roles,
        (SELECT COUNT(*) FROM saved s WHERE s.company_id = c.id) AS saves,
        (SELECT COUNT(*) FROM interest i WHERE i.company_id = c.id AND i.removed IS NULL) AS interest,
        (SELECT COUNT(*) FROM interaction x WHERE x.company_id = c.id AND x.type = 'Message sent' AND x.date >= ?) AS messages7,
        (SELECT COUNT(*) FROM interaction x WHERE x.company_id = c.id AND x.type = 'Reply' AND x.date >= ?) AS replies30,
        (SELECT MAX(date) FROM interaction x WHERE x.company_id = c.id) AS last_outreach,
        (SELECT COUNT(*) FROM position p JOIN person pe ON pe.id = p.person_id WHERE p.company_id = c.id AND p.card_kind IN ('cbs','speaker') AND pe.opted_out = 0) AS ties
       FROM company c`
    ).bind(week, month),
    env.DB.prepare("SELECT COUNT(DISTINCT p.company_id) AS n FROM position p JOIN person pe ON pe.id = p.person_id WHERE p.card_kind IN ('cbs','speaker') AND pe.opted_out = 0"),
    env.DB.prepare("SELECT COUNT(*) AS n FROM (SELECT person_id FROM interaction WHERE type = 'Message sent' AND date >= ? GROUP BY person_id HAVING COUNT(*) >= ?)").bind(week, threshold),
    env.DB.prepare("SELECT COUNT(*) AS n FROM profile"),
  ]);
  const rows = perCompany.results as Record<string, number | string | null>[];
  return json({
    threshold,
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
  const [flags, removals, runs, speakers, imports, funnel, freshness] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare("SELECT * FROM flag ORDER BY created DESC LIMIT 200"),
    env.DB.prepare("SELECT r.*, p.name AS person_name FROM removal_request r LEFT JOIN person p ON p.id = r.person_id ORDER BY created DESC"),
    env.DB.prepare("SELECT * FROM refresh_run ORDER BY started_at DESC LIMIT 10"),
    env.DB.prepare("SELECT * FROM speaker_candidate ORDER BY CASE decision WHEN 'review' THEN 0 WHEN 'add_company' THEN 1 WHEN 'approved' THEN 2 ELSE 3 END, event_date DESC"),
    env.DB.prepare("SELECT * FROM import_run ORDER BY at DESC LIMIT 5"),
    env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM app_user) AS signed_in, (SELECT COUNT(*) FROM profile) AS set_up,
        (SELECT COUNT(DISTINCT user_id) FROM saved) AS saved_one, (SELECT COUNT(DISTINCT user_id) FROM usage_event WHERE type = 'draft_opened') AS drafted,
        (SELECT COUNT(*) FROM interaction WHERE type = 'Message sent') AS sent, (SELECT COUNT(*) FROM interaction WHERE type = 'Reply') AS replies,
        (SELECT COUNT(*) FROM interaction WHERE type = 'Coffee chat') AS chats, (SELECT COUNT(*) FROM interest WHERE removed IS NULL) AS interest,
        (SELECT COUNT(DISTINCT user_id) FROM interaction WHERE date >= datetime('now','-7 days')) AS weekly_active`
    ),
    env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM role WHERE business = 1 AND closed_at IS NULL) AS open_roles,
        (SELECT COUNT(*) FROM role WHERE business = 1 AND closed_at IS NULL AND last_verified < date('now','-14 days')) AS unverified_roles,
        (SELECT COUNT(*) FROM role WHERE closed_at IS NOT NULL) AS closed_roles,
        (SELECT MIN(last_verified) FROM company) AS oldest_company, (SELECT COUNT(*) FROM person WHERE opted_out = 1) AS opted_out,
        (SELECT COUNT(*) FROM title_class WHERE source = 'ai') AS ai_titles, (SELECT COUNT(*) FROM title_class) AS titles`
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
  const { decision } = (await req.json()) as { decision: string };
  await env.DB.prepare("UPDATE speaker_candidate SET decision = ? WHERE id = ?").bind(decision, params.id).run();
  const s = await env.DB.prepare("SELECT * FROM speaker_candidate WHERE id = ?").bind(params.id).first<Record<string, string>>();
  // Approving a speaker at a directory company creates the person, position and affiliation.
  if (s && decision === "approved" && s.company_id) {
    const pid = `S-${s.id.slice(0, 12)}`;
    const source = s.event_id && /^\d+$/.test(s.event_id) ? `https://groups.gsb.columbia.edu/rsvp?id=${s.event_id}` : null;
    await env.DB.batch<Record<string, unknown>>([
      env.DB.prepare(
        `INSERT INTO person (id, name, headline, current_title, function, source, source_url, last_verified) VALUES (?, ?, ?, ?, NULL, 'CBS event listing', ?, ?) ON CONFLICT(id) DO NOTHING`
      ).bind(pid, s.speaker_name, `${s.speaker_title} at ${s.company_name}`, s.speaker_title, source, s.event_date || today()),
      env.DB.prepare(
        `INSERT INTO position (id, person_id, company_id, title, relationship, current, card_kind, source_url, last_verified) VALUES (?, ?, ?, ?, 'Speaker at a CBS event', 1, 'speaker', ?, ?) ON CONFLICT(id) DO NOTHING`
      ).bind(`X-${pid}`, pid, s.company_id, s.speaker_title, source, s.event_date || today()),
      env.DB.prepare(
        `INSERT INTO affiliation (id, person_id, type, club, event_name, event_date, source_url, status) VALUES (?, ?, 'Club event speaker', ?, ?, ?, ?, 'approved') ON CONFLICT(id) DO NOTHING`
      ).bind(`A-${pid}`, pid, s.club, s.event_title, s.event_date, source),
    ]);
  }
  return json({ ok: true });
}, "team");

on("POST", "/api/team/demo-activity", async ({ req, env }) => {
  const { action } = (await req.json()) as { action: "seed" | "clear" };
  return json(action === "clear" ? await clearDemoActivity(env) : await seedDemoActivity(env));
}, "team");

on("PUT", "/api/team/settings", async ({ req, env }) => {
  const { busyThreshold } = (await req.json()) as { busyThreshold: number };
  const n = Math.max(1, Math.min(50, Math.round(Number(busyThreshold) || 5)));
  await env.DB.prepare("INSERT INTO setting (key, value) VALUES ('busy_threshold', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(String(n)).run();
  return json({ busyThreshold: n });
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
  const fields: [string, string][] = [["name", "name"], ["oneLiner", "one_liner"], ["stage", "stage"], ["careersUrl", "careers_page_url"], ["sector", "sector"]];
  const sets = fields.filter(([k]) => typeof b[k] === "string");
  if (!sets.length) return err(400, "Nothing to update");
  await env.DB.prepare(`UPDATE company SET ${sets.map(([, col]) => `${col} = ?`).join(", ")}, last_verified = ? WHERE id = ?`)
    .bind(...sets.map(([k]) => b[k].trim() || null), today(), params.id)
    .run();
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
