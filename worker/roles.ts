/*
 * Live roles refresh. For each company with a public job board (Company.ats_api_url):
 *  1. fetch the board (Greenhouse, Ashby or Lever; public, no key)
 *  2. keep postings in New York or remote within the US
 *  3. keep business roles: rules first, then AI for titles the rules can't place (cached by title)
 *  4. pay only from the board's pay field or a range written in the posting; visa only from
 *     explicit wording, with the sentence kept as evidence
 *  5. upsert by posting URL; postings that disappear are marked closed
 * If a board fails, its roles are left as they were (last good data), and the run says so.
 */
import {
  classifyTitleByRules,
  isNycOrRemoteUS,
  jobTypeOf,
  normalizeLocation,
  payFromText,
  seniorityOf,
  stripHtml,
  visaFromText,
} from "../shared/functions";
import { classifyTitlesAI } from "./ai";
import type { Env } from "./env";

interface Posting {
  id: string;
  title: string;
  url: string;
  locations: string[];
  isRemote: boolean;
  employmentType: string | null;
  publishedAt: string | null;
  payField: string | null;
  text: string;
}

interface CompanyBoard {
  id: string;
  name: string;
  ats: string;
  ats_api_url: string;
}

const today = () => new Date().toISOString().slice(0, 10);
const titleKey = (t: string) => t.trim().toLowerCase().replace(/\s+/g, " ");

async function fetchBoard(c: CompanyBoard): Promise<Posting[]> {
  const res = await fetch(c.ats_api_url, { headers: { "User-Agent": "UnicornBridge/1.0 (CBS student project)", Accept: "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as unknown;
  if (c.ats === "greenhouse") {
    const jobs = (data as { jobs?: Record<string, unknown>[] }).jobs ?? [];
    return jobs.map((j) => {
      const offices = ((j.offices as { name?: string; location?: string }[] | undefined) ?? []).map((o) => o.location || o.name || "");
      const loc = (j.location as { name?: string } | undefined)?.name ?? "";
      const html = stripHtml(stripHtml(String(j.content ?? ""))); // Greenhouse escapes its HTML once
      return {
        id: String(j.id),
        title: String(j.title ?? ""),
        url: String(j.absolute_url ?? ""),
        locations: [loc, ...offices].filter(Boolean),
        isRemote: /remote/i.test(loc),
        employmentType: null,
        publishedAt: (j.first_published as string) ?? (j.updated_at as string) ?? null,
        payField: null,
        text: html,
      };
    });
  }
  if (c.ats === "ashby") {
    const jobs = (data as { jobs?: Record<string, unknown>[] }).jobs ?? [];
    return jobs
      .filter((j) => j.isListed !== false)
      .map((j) => {
        const secondary = ((j.secondaryLocations as { location?: string }[] | undefined) ?? []).map((s) => s.location ?? "");
        const comp = j.compensation as { compensationTierSummary?: string } | undefined;
        return {
          id: String(j.id),
          title: String(j.title ?? ""),
          url: String(j.jobUrl ?? ""),
          locations: [String(j.location ?? ""), ...secondary].filter(Boolean),
          isRemote: !!j.isRemote || j.workplaceType === "Remote",
          employmentType: (j.employmentType as string) ?? null,
          publishedAt: (j.publishedAt as string) ?? null,
          payField: comp?.compensationTierSummary || null,
          text: String(j.descriptionPlain ?? stripHtml(String(j.descriptionHtml ?? ""))),
        };
      });
  }
  if (c.ats === "lever") {
    const jobs = (data as Record<string, unknown>[]) ?? [];
    return jobs.map((j) => {
      const cat = (j.categories as { location?: string; commitment?: string; allLocations?: string[] }) ?? {};
      const sr = j.salaryRange as { min?: number; max?: number; currency?: string; interval?: string } | undefined;
      const fmt = (n: number) => (n >= 1000 ? `$${Math.round(n / 1000)}K` : `$${n}`);
      return {
        id: String(j.id),
        title: String(j.text ?? ""),
        url: String(j.hostedUrl ?? ""),
        locations: [cat.location ?? "", ...(cat.allLocations ?? [])].filter(Boolean),
        isRemote: j.workplaceType === "remote",
        employmentType: cat.commitment ?? null,
        publishedAt: typeof j.createdAt === "number" ? new Date(j.createdAt).toISOString() : null,
        payField: sr?.min && sr?.max ? `${fmt(sr.min)} – ${fmt(sr.max)}${sr.interval && !/year/i.test(sr.interval) ? ` ${sr.interval}` : ""}` : null,
        text: [j.descriptionPlain, j.additionalPlain, ...((j.lists as { content?: string }[] | undefined) ?? []).map((l) => stripHtml(l.content ?? ""))].filter(Boolean).join("\n"),
      };
    });
  }
  throw new Error(`Unknown job board type ${c.ats}`);
}

export interface RefreshSummary {
  boards: number;
  ok: number;
  failed: { company: string; error: string }[];
  postingsSeen: number;
  kept: number;
  newRoles: number;
  closed: number;
  aiClassified: number;
  unclassifiedSkipped: number;
}

export async function refreshRoles(env: Env, onlyCompanyIds?: string[]): Promise<RefreshSummary> {
  const runId = crypto.randomUUID();
  const started = new Date().toISOString();
  await env.DB.prepare("INSERT INTO refresh_run (id, kind, started_at, status) VALUES (?, 'roles', ?, 'running')").bind(runId, started).run();

  const all = (await env.DB.prepare("SELECT id, name, ats, ats_api_url FROM company WHERE ats_api_url IS NOT NULL AND ats IS NOT NULL").all<CompanyBoard>()).results;
  const boards = onlyCompanyIds?.length ? all.filter((c) => onlyCompanyIds.includes(c.id)) : all;
  const summary: RefreshSummary = { boards: boards.length, ok: 0, failed: [], postingsSeen: 0, kept: 0, newRoles: 0, closed: 0, aiClassified: 0, unclassifiedSkipped: 0 };

  // 1. Fetch boards, six at a time.
  const fetched: { c: CompanyBoard; postings: Posting[] }[] = [];
  for (let i = 0; i < boards.length; i += 6) {
    const batch = boards.slice(i, i + 6);
    const results = await Promise.allSettled(batch.map((c) => fetchBoard(c)));
    results.forEach((r, k) => {
      if (r.status === "fulfilled") fetched.push({ c: batch[k], postings: r.value });
      else summary.failed.push({ company: batch[k].name, error: String(r.reason?.message ?? r.reason) });
    });
  }
  summary.ok = fetched.length;

  // 2. Location filter, then classification (cache → rules → AI).
  const cache = new Map<string, { business: boolean; fn: string | null }>();
  // Only answers from AI or a person are reused; rules are re-run each time so rule fixes apply.
  for (const row of (await env.DB.prepare("SELECT title_norm, business, function FROM title_class WHERE source IN ('ai', 'human')").all<{ title_norm: string; business: number; function: string | null }>()).results)
    cache.set(row.title_norm, { business: !!row.business, fn: row.function });
  const local = fetched.map(({ c, postings }) => ({ c, all: postings, postings: postings.filter((p) => isNycOrRemoteUS(p.locations, p.isRemote, p.title)) }));
  const unknown = new Set<string>();
  const newClass: { key: string; business: boolean; fn: string | null; source: string }[] = [];
  for (const { postings } of local) {
    for (const p of postings) {
      summary.postingsSeen++;
      const key = titleKey(p.title);
      if (cache.has(key)) continue;
      const r = classifyTitleByRules(p.title);
      if (r) {
        cache.set(key, { business: r.business, fn: r.fn });
        newClass.push({ key, business: r.business, fn: r.fn, source: "rules" });
      } else unknown.add(p.title);
    }
  }
  if (unknown.size && env.ANTHROPIC_API_KEY) {
    try {
      const ai = await classifyTitlesAI(env, [...unknown]);
      for (const [title, v] of ai) {
        const key = titleKey(title);
        cache.set(key, v);
        newClass.push({ key, business: v.business, fn: v.fn, source: "ai" });
        summary.aiClassified++;
      }
    } catch (e) {
      summary.failed.push({ company: "(AI classification)", error: String((e as Error).message ?? e) });
    }
  }
  // Titles nobody could place are listed for the team (and retried next run); their postings are skipped.
  for (const t of unknown) if (!cache.has(titleKey(t))) newClass.push({ key: titleKey(t), business: false, fn: null, source: "unknown" });
  const now = new Date().toISOString();
  for (let i = 0; i < newClass.length; i += 50) {
    await env.DB.batch(
      newClass.slice(i, i + 50).map((n) =>
        env.DB.prepare("INSERT INTO title_class (title_norm, business, function, source, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(title_norm) DO UPDATE SET business = excluded.business, function = excluded.function, source = excluded.source, updated_at = excluded.updated_at WHERE title_class.source NOT IN ('ai', 'human')").bind(n.key, n.business ? 1 : 0, n.fn, n.source, now)
      )
    );
  }

  // 3. Upsert per company.
  const d = today();
  for (const { c, all: allPostings, postings } of local) {
    const existing = (await env.DB.prepare("SELECT id, posting_url, class_source, function, pay_stated FROM role WHERE company_id = ?").bind(c.id).all<{ id: string; posting_url: string; class_source: string; function: string | null; pay_stated: string | null }>()).results;
    const byUrl = new Map(existing.map((r) => [r.posting_url, r]));
    const keptUrls = new Set<string>();
    const stmts: D1PreparedStatement[] = [];
    for (const p of postings) {
      const prev = byUrl.get(p.url);
      const reviewed = prev && (prev.class_source === "seed" || prev.class_source === "human");
      // A role a person already reviewed stays, whatever the rules say about its title.
      const cls = reviewed ? { business: true, fn: prev!.function } : cache.get(titleKey(p.title));
      if (!cls) {
        summary.unclassifiedSkipped++;
        continue;
      }
      if (!cls.business) continue;
      keptUrls.add(p.url);
      summary.kept++;
      const payFromPosting = p.payField ? { pay: p.payField, evidence: "Job board pay field" } : payFromText(p.text);
      const visa = visaFromText(p.text);
      const jobType = jobTypeOf(p.title, p.employmentType);
      const location = normalizeLocation(p.locations, p.isRemote);
      const posted = p.publishedAt ? p.publishedAt.slice(0, 10) : null;
      if (prev) {
        const keepFn = prev.class_source === "seed" || prev.class_source === "human";
        stmts.push(
          env.DB.prepare(
            `UPDATE role SET title_as_posted = ?, function = ?, class_source = ?, job_type = ?, seniority = ?, location = ?, pay_stated = ?, pay_evidence = ?, visa_stated = ?, visa_evidence = ?, posted_date = COALESCE(?, posted_date), source = ?, last_verified = ?, closed_at = NULL WHERE id = ?`
          ).bind(
            p.title,
            keepFn ? prev.function : cls.fn,
            keepFn ? prev.class_source : "refresh",
            jobType,
            seniorityOf(p.title),
            location,
            payFromPosting?.pay ?? prev.pay_stated,
            payFromPosting?.evidence ?? null,
            visa.visa,
            visa.evidence || null,
            posted,
            `${c.ats} public job board API`,
            d,
            prev.id
          )
        );
      } else {
        summary.newRoles++;
        stmts.push(
          env.DB.prepare(
            `INSERT INTO role (id, company_id, ats_posting_id, title_as_posted, function, business, class_source, job_type, seniority, location, pay_stated, pay_evidence, visa_stated, visa_evidence, posting_url, posted_date, source, first_seen, last_verified)
             VALUES (?, ?, ?, ?, ?, 1, 'refresh', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(posting_url) DO NOTHING`
          ).bind(
            `${c.id}-${p.id}`.slice(0, 120),
            c.id,
            p.id,
            p.title,
            cls.fn,
            jobType,
            seniorityOf(p.title),
            location,
            payFromPosting?.pay ?? null,
            payFromPosting?.evidence ?? null,
            visa.visa,
            visa.evidence || null,
            p.url,
            posted,
            `${c.ats} public job board API`,
            d,
            d
          )
        );
      }
    }
    // Postings gone from the board (or no longer a NYC business role) are closed.
    for (const r of existing) {
      if (!keptUrls.has(r.posting_url)) {
        stmts.push(env.DB.prepare("UPDATE role SET closed_at = COALESCE(closed_at, ?) WHERE id = ?").bind(d, r.id));
        summary.closed++;
      }
    }
    stmts.push(
      env.DB.prepare("UPDATE company SET open_roles_total = ?, open_nyc_business_roles = ?, roles_refreshed_at = ?, ats_checked = ? WHERE id = ?").bind(allPostings.length, keptUrls.size, now, d, c.id)
    );
    for (let i = 0; i < stmts.length; i += 80) await env.DB.batch(stmts.slice(i, i + 80));
  }
  // Closed count above includes roles already closed; report only newly closed ones.
  summary.closed = (await env.DB.prepare("SELECT COUNT(*) AS n FROM role WHERE closed_at = ?").bind(d).first<{ n: number }>())?.n ?? 0;

  await env.DB.prepare("UPDATE refresh_run SET finished_at = ?, status = ?, summary = ? WHERE id = ?")
    .bind(new Date().toISOString(), summary.failed.length ? "partial" : "ok", JSON.stringify(summary), runId)
    .run();
  return summary;
}
