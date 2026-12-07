/*
 * Seed import: parse and check the data CSVs, then turn them into database rows.
 * The same code runs in the local seed script and behind the team's Data upload page,
 * so a CSV that loads locally loads in production.
 *
 * Rules enforced here, not in the UI (DATA_GUIDE_FOR_AGENT.md):
 *  - Who appears is decided by Position.show_on_card (plus current CBS students as peers
 *    and approved CBS speakers). The UI never recomputes it.
 *  - connection_degree_to_arthur and verification_note are never imported.
 *  - Course auditors, Columbia undergrads and unverified non-CBS programs can't be shown.
 */
import { SEED_FUNCTION_MAP, pastEmployersFromHeadline, personFunctionByRules } from "./functions";

export type Row = Record<string, string>;

/* ---------- CSV ---------- */
export function parseCsv(text: string): Row[] {
  const src = text.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let q = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else q = false;
      } else field += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    if (row.some((c) => c !== "")) rows.push(row);
  }
  const [head, ...body] = rows;
  if (!head) return [];
  const keys = head.map((h) => h.trim());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}

export function toCsv(rows: Row[], keys?: string[]): string {
  const ks = keys ?? Object.keys(rows[0] ?? {});
  const esc = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [ks.join(","), ...rows.map((r) => ks.map((k) => esc(r[k] ?? "")).join(","))].join("\n") + "\n";
}

/* ---------- Normalized records ---------- */
export interface CompanyRec {
  id: string; name: string; one_liner: string; hq: string; sector: string; stage: string | null;
  last_round_size_musd: number | null; last_round_date: string | null; prior_round_size_musd: number | null;
  total_raised_musd: number | null; investors: string | null; valuation_busd: number | null;
  prior_valuation_busd: number | null; prior_valuation_date: string | null;
  valuation_date: string | null; valuation_source_url: string | null; prior_round_label: string | null; prior_round_date: string | null; prior_round_source_url: string | null;
  headcount_band: string | null; headcount_source_url: string | null; headcount_as_of: string | null;
  total_raised_source_url: string | null;
  valuation_estimate: number;
  step_up: number | null; step_up_rounds: string | null; step_up_source: string | null;
  source_url: string; data_source: string; last_verified: string; linkedin_url: string | null;
  cbs_lookup: string; cbs_people_found: number | null; ats: string | null; ats_token: string | null;
  ats_api_url: string | null; ats_confidence: string | null; careers_page_url: string | null;
  open_roles_total: number | null; open_nyc_business_roles: number | null; ats_checked: string | null;
}
export interface PersonRec {
  id: string; name: string; linkedin_url: string | null; headline: string | null; cbs_program: string | null;
  cbs_class_year: string | null; profile_checked: number; current_title: string | null; start_month: string | null;
  location: string | null; past_employers: string; function: string | null; source: string; source_url: string;
  last_verified: string; opted_out: number;
}
export interface PositionRec {
  id: string; person_id: string; company_id: string; title: string; relationship: string; current: number;
  show_on_card: number; card_kind: "cbs" | "peer" | "speaker" | "hidden"; source_url: string; last_verified: string;
}
export interface AffiliationRec {
  id: string; person_id: string; type: string; club: string | null; event_name: string; event_date: string | null;
  source_url: string | null; status: string;
}
export interface RoleRec {
  id: string; company_id: string; title_as_posted: string; function: string | null; business: number; class_source: string;
  job_type: string; location: string; pay_stated: string | null; visa_stated: string; posting_url: string;
  posted_date: string | null; source: string; first_seen: string; last_verified: string; closed_at: string | null;
}
export interface EngagementRec {
  id: string; company_id: string; type: string; title: string; academic_year: string | null; event_date: string | null;
  organizer: string | null; location: string | null; people: string; source_url: string | null; note: string | null;
}
export interface SeedBundle {
  companies: CompanyRec[]; people: PersonRec[]; positions: PositionRec[]; affiliations: AffiliationRec[]; roles: RoleRec[];
  engagements?: EngagementRec[];
}
export interface ImportReport {
  ok: boolean;
  errors: string[];
  warnings: string[];
  counts: Record<string, number>;
}

const num = (v: string | undefined) => {
  if (v === undefined || v.trim() === "") return null;
  const n = Number(v.replace(/[$,]/g, ""));
  return Number.isFinite(n) ? n : null;
};
const str = (v: string | undefined) => (v === undefined || v.trim() === "" ? null : v.trim());
/** LinkedIn's company-size bands. Accepts "11-50", "11–50" or "11-50 employees"; anything else is dropped with a warning. */
export const HEADCOUNT_BANDS = ["1-10", "11-50", "51-200", "201-500", "501-1,000", "1,001-5,000", "5,001-10,000", "10,001+"];
export function headcountBand(v: string | undefined): string | null | undefined {
  const t = str(v);
  if (!t) return null;
  const k = t.replace(/employees?/i, "").replace(/[–—]/g, "-").replace(/,/g, "").replace(/\s/g, "");
  const hit = HEADCOUNT_BANDS.find((b) => b.replace(/,/g, "") === k);
  return hit ?? undefined;
}
const yes = (v: string | undefined) => /^(yes|true|1)$/i.test((v ?? "").trim());

const REQUIRED: Record<string, string[]> = {
  Company: ["company_id", "name", "one_liner", "hq", "sector", "source_url", "last_verified"],
  Person: ["person_id", "name", "linkedin_url", "cbs_program", "source_url", "last_verified", "opted_out"],
  Position: ["position_id", "person_id", "company_id", "title", "relationship", "current", "show_on_card"],
  Role: ["role_id", "company_id", "title_as_posted", "posting_url"],
};
const NEVER_IMPORT = ["connection_degree_to_arthur", "verification_note"];
const HIDDEN_PROGRAM = /course audit|columbia undergraduate|possibly non-cbs/i;

export interface SeedInput {
  Company: Row[];
  Person: Row[];
  Position: Row[];
  Role?: Row[];
  Engagement?: Row[]; // CBS history: engagement_id, company_id, type, title, academic_year, event_date, organizer, location, people (ids or names, | separated), source_url, note
  Affiliation?: Row[]; // speaker ties: speaker_name, speaker_title, company_id, event_name, event_date, club, type, source_url, status
}

export function buildBundle(input: SeedInput): { bundle: SeedBundle; report: ImportReport } {
  const errors: string[] = [];
  const warnings: string[] = [];
  for (const [table, keys] of Object.entries(REQUIRED)) {
    const rows = (input as unknown as Record<string, Row[] | undefined>)[table];
    if (!rows) {
      if (table !== "Role") errors.push(`${table}.csv is missing`);
      continue;
    }
    const have = new Set(Object.keys(rows[0] ?? {}));
    const missing = keys.filter((k) => !have.has(k));
    if (missing.length) errors.push(`${table}.csv is missing columns: ${missing.join(", ")}`);
    const ignored = NEVER_IMPORT.filter((k) => have.has(k));
    if (ignored.length) warnings.push(`${table}.csv: ${ignored.join(", ")} ignored by design (never stored)`);
  }
  if (errors.length) return { bundle: { companies: [], people: [], positions: [], affiliations: [], roles: [] }, report: { ok: false, errors, warnings, counts: {} } };

  const dupes = (rows: Row[], key: string, table: string) => {
    const seen = new Set<string>();
    for (const r of rows) {
      if (seen.has(r[key])) errors.push(`${table}: duplicate ${key} ${r[key]}`);
      seen.add(r[key]);
    }
  };
  dupes(input.Company, "company_id", "Company");
  dupes(input.Person, "person_id", "Person");
  dupes(input.Position, "position_id", "Position");
  if (input.Role) dupes(input.Role, "role_id", "Role");

  for (const c of input.Company)
    if (headcountBand(c.headcount_band) === undefined) warnings.push(`Company ${c.company_id}: headcount "${c.headcount_band}" isn't a LinkedIn band (${HEADCOUNT_BANDS.join(", ")}), left blank`);
  const companies: CompanyRec[] = input.Company.map((c) => ({
    id: c.company_id,
    name: c.name,
    one_liner: c.one_liner,
    hq: c.hq,
    sector: c.sector,
    stage: str(c.stage),
    last_round_size_musd: num(c.last_round_size_musd),
    last_round_date: str(c.last_round_date),
    prior_round_size_musd: num(c.prior_round_size_musd),
    total_raised_musd: num(c.total_raised_musd),
    investors: str(c.investors),
    valuation_busd: num(c.valuation_busd_reported),
    prior_valuation_busd: num(c.prior_valuation_busd),
    prior_valuation_date: str(c.prior_valuation_date),
    valuation_date: str(c.valuation_date),
    valuation_source_url: str(c.valuation_source_url),
    prior_round_label: str(c.prior_round_label),
    prior_round_date: str(c.prior_round_date),
    prior_round_source_url: str(c.prior_round_source_url),
    headcount_band: headcountBand(c.headcount_band) ?? null,
    headcount_source_url: str(c.headcount_source_url),
    headcount_as_of: str(c.headcount_as_of),
    total_raised_source_url: str(c.total_raised_source_url),
    // 1 when the valuation is a press estimate (e.g. Calcalist), not a company disclosure.
    valuation_estimate: c.valuation_estimate === "1" ? 1 : 0,
    // The original seed's step_up column was a round-size ratio; only a sourced valuation step-up is kept.
    step_up: str(c.step_up_source) ? num(c.step_up) : null,
    step_up_rounds: str(c.step_up_rounds),
    step_up_source: str(c.step_up_source),
    source_url: c.source_url,
    data_source: c.data_source ?? "",
    last_verified: c.last_verified,
    linkedin_url: str(c.linkedin_url),
    cbs_lookup: c.cbs_lookup ?? "",
    cbs_people_found: num(c.cbs_people_found),
    ats: str(c.ats),
    ats_token: str(c.ats_token),
    ats_api_url: str(c.ats_api_url),
    ats_confidence: str(c.ats_confidence),
    careers_page_url: str(c.careers_page_url),
    open_roles_total: num(c.open_roles_total),
    open_nyc_business_roles: num(c.open_nyc_business_roles),
    ats_checked: str(c.ats_checked),
  }));
  const companyIds = new Set(companies.map((c) => c.id));

  const people: PersonRec[] = input.Person.map((p) => {
    const title = str(p.current_title);
    return {
      id: p.person_id,
      name: p.name,
      linkedin_url: str(p.linkedin_url),
      headline: str(p.headline),
      cbs_program: str(p.cbs_program),
      cbs_class_year: str(p.cbs_class_year),
      profile_checked: yes(p.profile_checked) ? 1 : 0,
      current_title: title,
      start_month: str(p.start_month),
      location: str(p.location),
      // Checked past employers, plus any the public headline names ("ex-Bain").
      past_employers: JSON.stringify([...new Set([...(p.past_employers ?? "").split("|").map((s) => s.trim()).filter(Boolean), ...pastEmployersFromHeadline(p.headline)])]),
      // A checked function wins; "other" is re-read from the title or headline, since profile titles ("CRO @ Headway") differ from postings.
      function: (str(p.function) && p.function !== "other" ? str(p.function) : null) ?? personFunctionByRules(title ?? p.headline ?? ""),
      source: p.source || "LinkedIn company People tab, CBS school filter",
      source_url: p.source_url,
      last_verified: p.last_verified,
      opted_out: yes(p.opted_out) ? 1 : 0,
    };
  });
  const personById = new Map(people.map((p) => [p.id, p]));

  const positions: PositionRec[] = [];
  for (const x of input.Position) {
    if (!personById.has(x.person_id)) errors.push(`Position ${x.position_id}: unknown person ${x.person_id}`);
    if (!companyIds.has(x.company_id)) errors.push(`Position ${x.position_id}: unknown company ${x.company_id}`);
    const person = personById.get(x.person_id);
    const show = yes(x.show_on_card);
    const current = yes(x.current);
    if (show && person?.cbs_program && HIDDEN_PROGRAM.test(person.cbs_program))
      errors.push(`Position ${x.position_id}: ${person.name} is "${person.cbs_program}" and can't have show_on_card = yes`);
    const peer = /^current cbs student/i.test(x.relationship);
    const speaker = /^speaker at a cbs event/i.test(x.relationship);
    positions.push({
      id: x.position_id,
      person_id: x.person_id,
      company_id: x.company_id,
      title: x.title,
      relationship: x.relationship,
      current: current ? 1 : 0,
      show_on_card: show ? 1 : 0,
      card_kind: !current ? "hidden" : show ? "cbs" : peer ? "peer" : speaker ? "speaker" : "hidden",
      source_url: x.source_url,
      last_verified: x.last_verified,
    });
  }

  // Speaker ties: a speaker becomes a person (public event info only) with a current position.
  const affiliations: AffiliationRec[] = [];
  for (const a of input.Affiliation ?? []) {
    if (!companyIds.has(a.company_id)) {
      warnings.push(`Affiliation ${a.affiliation_id}: company ${a.company_id || a.company_name} is not in the directory, skipped`);
      continue;
    }
    const status = (a.status || "pending").toLowerCase();
    let person = people.find((p) => p.name.toLowerCase() === a.speaker_name.toLowerCase());
    if (!person) {
      person = {
        id: `S-${a.affiliation_id}`,
        name: a.speaker_name,
        linkedin_url: a.speaker_linkedin?.trim() || (/linkedin\.com\/in\//i.test(a.source_url || "") ? a.source_url : null),
        headline: `${a.speaker_title} at ${a.company_name}`,
        // Optional: a Columbia tie the team confirmed (e.g. "Columbia alum"); shown as the label, never as CBS.
        cbs_program: /^columbia\b/i.test(a.speaker_program || "") ? a.speaker_program : null,
        cbs_class_year: null,
        profile_checked: 0,
        current_title: a.speaker_title,
        start_month: null,
        location: null,
        past_employers: "[]",
        function: personFunctionByRules(a.speaker_title),
        source: "CBS event listing",
        source_url: a.source_url || "",
        // Verified when the event happened, or today for a talk that's still ahead.
        // Compared by full date, so a talk later this month is never "verified" in the future.
        last_verified: ((d, today) => (d && d <= today ? d : today))(a.event_date ? `${a.event_date}${a.event_date.length === 7 ? "-01" : ""}` : "", new Date().toISOString().slice(0, 10)),
        opted_out: 0,
      };
      people.push(person);
      personById.set(person.id, person);
    }
    if (!positions.some((x) => x.person_id === person!.id && x.company_id === a.company_id)) {
      positions.push({
        id: `X-${a.affiliation_id}`,
        person_id: person.id,
        company_id: a.company_id,
        title: a.speaker_title,
        relationship: "Speaker at a CBS event",
        current: 1,
        show_on_card: 0,
        card_kind: status === "approved" ? "speaker" : "hidden",
        source_url: a.source_url || "",
        last_verified: person.last_verified,
      });
    }
    affiliations.push({
      id: a.affiliation_id,
      person_id: person.id,
      type: a.type || "Campus speaker",
      club: str(a.club),
      event_name: a.event_name,
      event_date: str(a.event_date),
      source_url: str(a.source_url),
      status,
    });
  }

  // A speaker shows only while one of their speaker ties is approved.
  for (const x of positions) {
    if (x.relationship && /^speaker at a cbs event/i.test(x.relationship)) {
      const approved = affiliations.some((a) => a.person_id === x.person_id && a.status === "approved");
      x.card_kind = x.current && approved ? "speaker" : "hidden";
    }
  }

  const roles: RoleRec[] = [];
  for (const r of input.Role ?? []) {
    if (!companyIds.has(r.company_id)) errors.push(`Role ${r.role_id}: unknown company ${r.company_id}`);
    const fn = SEED_FUNCTION_MAP[r.function] ?? (r.function && /^[a-z-]+$/.test(r.function) ? r.function : null);
    const visa = /^(yes|no)$/i.test(r.visa_stated) ? (r.visa_stated[0].toUpperCase() + r.visa_stated.slice(1).toLowerCase()) : "Not stated";
    roles.push({
      id: r.role_id,
      company_id: r.company_id,
      title_as_posted: r.title_as_posted,
      function: fn,
      business: 1,
      class_source: "seed",
      job_type: r.job_type || "Full-time",
      location: r.location || "",
      pay_stated: str(r.pay_stated) && !/^not stated$/i.test(r.pay_stated) ? r.pay_stated : null,
      visa_stated: visa,
      posting_url: r.posting_url,
      posted_date: str(r.posted_date),
      source: r.source || "seed",
      first_seen: r.first_seen || r.last_verified,
      last_verified: r.last_verified,
      closed_at: /closed/i.test(r.status ?? "") ? r.last_verified : null,
    });
  }

  let engagements: EngagementRec[] | undefined;
  if (input.Engagement) {
    engagements = [];
    for (const e of input.Engagement) {
      if (!companyIds.has(e.company_id)) {
        errors.push(`Engagement ${e.engagement_id}: unknown company ${e.company_id}`);
        continue;
      }
      const ids = (e.people ?? "")
        .split("|")
        .map((x) => x.trim())
        .filter(Boolean)
        .map((x) => personById.get(x)?.id ?? people.find((p) => p.name.toLowerCase() === x.toLowerCase())?.id ?? null)
        .filter((x): x is string => !!x);
      engagements.push({
        id: e.engagement_id, company_id: e.company_id, type: e.type, title: e.title, academic_year: str(e.academic_year), event_date: str(e.event_date),
        organizer: str(e.organizer), location: str(e.location), people: JSON.stringify(ids), source_url: str(e.source_url), note: str(e.note),
      });
    }
  }

  const shown = positions.filter((p) => p.card_kind !== "hidden").length;
  return {
    bundle: { companies, people, positions, affiliations, roles, engagements },
    report: {
      ok: errors.length === 0,
      errors,
      warnings,
      counts: {
        companies: companies.length,
        people: people.length,
        positions: positions.length,
        shown_on_cards: shown,
        cbs: positions.filter((p) => p.card_kind === "cbs").length,
        peers: positions.filter((p) => p.card_kind === "peer").length,
        speakers: positions.filter((p) => p.card_kind === "speaker").length,
        affiliations: affiliations.length,
        roles: roles.length,
        engagements: engagements?.length ?? 0,
      },
    },
  };
}

/* ---------- SQL ---------- */
const lit = (v: unknown): string => {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "NULL";
  return `'${String(v).replace(/'/g, "''")}'`;
};

export function insertSql(table: string, rows: object[]): string[] {
  return rows.map((r) => {
    const keys = Object.keys(r);
    return `INSERT INTO ${table} (${keys.join(", ")}) VALUES (${keys.map((k) => lit((r as Record<string, unknown>)[k])).join(", ")});`;
  });
}

/** Statements that replace the collected tables. Student activity, flags and roles found by the refresh are kept. */
export function bundleToSql(b: SeedBundle, opts: { replaceRoles?: boolean } = {}): string[] {
  const out = [
    "PRAGMA defer_foreign_keys = true;",
    "DELETE FROM affiliation;",
    ...(b.engagements ? ["DELETE FROM company_engagement;"] : []),
    "DELETE FROM position;",
    "DELETE FROM person;",
    ...(opts.replaceRoles ? ["DELETE FROM role;"] : []),
    "DELETE FROM company;",
    ...insertSql("company", b.companies),
    ...insertSql("person", b.people),
    ...insertSql("position", b.positions),
    ...insertSql("affiliation", b.affiliations),
  ];
  for (const r of b.roles) {
    const keys = Object.keys(r);
    out.push(
      `INSERT INTO role (${keys.join(", ")}) VALUES (${keys.map((k) => lit((r as unknown as Record<string, unknown>)[k])).join(", ")}) ON CONFLICT(posting_url) DO NOTHING;`
    );
  }
  if (b.engagements) out.push(...insertSql("company_engagement", b.engagements));
  // A removal honored earlier stays honored even if a re-uploaded CSV says opted_out = no.
  out.push("UPDATE person SET opted_out = 1 WHERE id IN (SELECT person_id FROM removal_request WHERE status = 'Done' AND person_id IS NOT NULL);");
  return out;
}
