/*
 * Demo activity for the presentation: simulated students (ids "demo-*") saving companies, joining
 * interest lists and logging outreach, weighted toward high-valuation companies with CBS people.
 *
 * Honesty rules: it only feeds the CMC view and team metrics, which say it's simulated. It never
 * changes what students see about real people (busy tags, reply counts exclude demo students),
 * and one click clears it.
 */
import type { Env } from "./env";

// Deterministic pseudo-random, so the demo looks the same every time it's loaded.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

export async function seedDemoActivity(env: Env, students = 60) {
  await clearDemoActivity(env);
  const r = rng(20261207);
  const companies = (
    await env.DB.prepare(
      `SELECT c.id, COALESCE(c.valuation_busd, 0) AS v, COALESCE(c.open_nyc_business_roles, 0) AS roles,
        (SELECT COUNT(*) FROM position p WHERE p.company_id = c.id AND p.card_kind IN ('cbs','speaker')) AS ppl
       FROM company c`
    ).all<{ id: string; v: number; roles: number; ppl: number }>()
  ).results;
  // Weight: valuation, CBS people and open roles, so unicorns with CBS paths draw the most interest.
  const weight = (c: (typeof companies)[number]) => 0.3 + Math.min(c.v, 20) / 4 + c.ppl * 0.8 + Math.min(c.roles, 40) / 20;
  const total = companies.reduce((n, c) => n + weight(c), 0);
  const pick = () => {
    let x = r() * total;
    for (const c of companies) if ((x -= weight(c)) <= 0) return c;
    return companies[companies.length - 1];
  };
  const people = (await env.DB.prepare("SELECT person_id, company_id FROM position WHERE card_kind IN ('cbs','speaker')").all<{ person_id: string; company_id: string }>()).results;
  const openRoles = (await env.DB.prepare("SELECT id, company_id, title_as_posted FROM role WHERE business = 1 AND closed_at IS NULL").all<{ id: string; company_id: string; title_as_posted: string }>()).results;
  const now = Date.now();
  const at = (daysAgo: number) => new Date(now - daysAgo * 864e5 - Math.floor(r() * 8) * 36e5).toISOString();
  const stmts: D1PreparedStatement[] = [];
  const STAGES = ["Saved", "Saved", "Reached out", "Reached out", "In conversation", "Coffee chat", "Applied"];

  for (let i = 1; i <= students; i++) {
    const uid = `demo-${String(i).padStart(3, "0")}`;
    stmts.push(env.DB.prepare("INSERT INTO app_user (id, email, first_name, last_name, created_at) VALUES (?, ?, 'Demo', 'Student', ?)").bind(uid, `${uid}@demo.invalid`, at(20 + Math.floor(r() * 20))));
    stmts.push(
      env.DB.prepare("INSERT INTO profile (user_id, program, class_year, target_functions, needs_visa, updated_at) VALUES (?, 'MBA', ?, '[]', ?, ?)").bind(uid, r() < 0.55 ? "2027" : "2028", r() < 0.4 ? 1 : 0, at(18))
    );
    const chosen = new Set<string>();
    const n = 2 + Math.floor(r() * 6);
    while (chosen.size < n) chosen.add(pick().id);
    for (const cid of chosen) {
      const stage = STAGES[Math.floor(r() * STAGES.length)];
      stmts.push(env.DB.prepare("INSERT INTO saved (id, user_id, company_id, stage, date_saved, stage_changed) VALUES (?, ?, ?, ?, ?, ?)").bind(`${uid}-sv-${cid}`, uid, cid, stage, at(15 + Math.floor(r() * 15)), at(Math.floor(r() * 14))));
      if (r() < 0.5) stmts.push(env.DB.prepare("INSERT INTO interest (id, user_id, company_id, resume_name, consent, joined) VALUES (?, ?, ?, 'resume.pdf', 1, ?)").bind(`${uid}-il-${cid}`, uid, cid, at(Math.floor(r() * 25))));
      // Roles they track at this company: most stop at Interested; Applied students have applied, a few went further.
      const roles = openRoles.filter((x) => x.company_id === cid);
      if (roles.length && (stage === "Applied" || r() < 0.3)) {
        const role = roles[Math.floor(r() * roles.length)];
        const status = stage === "Applied" ? (r() < 0.25 ? "Interviewing" : "Applied") : "Interested";
        stmts.push(env.DB.prepare("INSERT OR IGNORE INTO role_track (user_id, company_id, role_id, role_title, status, updated_at) VALUES (?, ?, ?, ?, ?, ?)").bind(uid, cid, role.id, role.title_as_posted.trim().slice(0, 200), status, at(Math.floor(r() * 10))));
      }
      const here = people.filter((p) => p.company_id === cid);
      if (stage !== "Saved" && here.length) {
        const p = here[Math.floor(r() * here.length)];
        const sent = Math.floor(r() * 12);
        stmts.push(env.DB.prepare("INSERT INTO interaction (id, user_id, person_id, company_id, type, captured_via, date, note) VALUES (?, ?, ?, ?, 'Message sent', 'Mark as sent button', ?, '')").bind(`${uid}-m-${cid}`, uid, p.person_id, cid, at(sent)));
        if (r() < 0.45) stmts.push(env.DB.prepare("INSERT INTO interaction (id, user_id, person_id, company_id, type, captured_via, date, note) VALUES (?, ?, ?, ?, 'Reply', 'Logged manually', ?, '')").bind(`${uid}-r-${cid}`, uid, p.person_id, cid, at(Math.max(0, sent - 2))));
        if (stage === "Coffee chat" || stage === "Applied") stmts.push(env.DB.prepare("INSERT INTO interaction (id, user_id, person_id, company_id, type, captured_via, date, note) VALUES (?, ?, ?, ?, 'Coffee chat', 'Logged manually', ?, '')").bind(`${uid}-c-${cid}`, uid, p.person_id, cid, at(Math.max(0, sent - 4))));
      }
    }
    stmts.push(env.DB.prepare("INSERT INTO usage_event (id, user_id, type, at) VALUES (?, ?, 'draft_opened', ?)").bind(`${uid}-ev`, uid, at(10)));
    // Students browse more companies than they save: a view for each saved company, plus a few they only looked at.
    const viewed = new Set(chosen);
    const extra = 2 + Math.floor(r() * 6);
    while (viewed.size < chosen.size + extra) viewed.add(pick().id);
    for (const cid of viewed) stmts.push(env.DB.prepare("INSERT INTO usage_event (id, user_id, type, company_id, at) VALUES (?, ?, 'company_viewed', ?, ?)").bind(`${uid}-v-${cid}`, uid, cid, at(Math.floor(r() * 28))));
  }
  for (let i = 0; i < stmts.length; i += 90) await env.DB.batch(stmts.slice(i, i + 90));
  return { students, rows: stmts.length };
}

export async function clearDemoActivity(env: Env) {
  const like = "demo-%";
  await env.DB.batch([
    env.DB.prepare("DELETE FROM interaction WHERE user_id LIKE ?").bind(like),
    env.DB.prepare("DELETE FROM saved WHERE user_id LIKE ?").bind(like),
    env.DB.prepare("DELETE FROM interest WHERE user_id LIKE ?").bind(like),
    env.DB.prepare("DELETE FROM usage_event WHERE user_id LIKE ?").bind(like),
    env.DB.prepare("DELETE FROM role_track WHERE user_id LIKE ?").bind(like),
    env.DB.prepare("DELETE FROM contact WHERE user_id LIKE ?").bind(like),
    env.DB.prepare("DELETE FROM profile WHERE user_id LIKE ?").bind(like),
    env.DB.prepare("DELETE FROM app_user WHERE id LIKE ?").bind(like),
  ]);
  return { cleared: true };
}
