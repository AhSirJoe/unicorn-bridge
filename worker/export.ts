/*
 * Exports the current data in the same CSV format the upload takes, so the CMC can download,
 * edit in Excel or Sheets, and upload again. Also fills in tables a partial upload leaves out.
 */
import { toCsv, type Row } from "../shared/seed";
import type { Env } from "./env";

const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export async function exportTables(env: Env): Promise<Record<"Company" | "Person" | "Position" | "Affiliation" | "Engagement", Row[]>> {
  const [companies, people, positions, affs, engs] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare("SELECT * FROM company ORDER BY id"),
    env.DB.prepare("SELECT * FROM person ORDER BY id"),
    env.DB.prepare("SELECT * FROM position ORDER BY id"),
    env.DB.prepare("SELECT a.*, p.name AS speaker_name, p.current_title AS speaker_title, x.company_id, c.name AS company_name FROM affiliation a JOIN person p ON p.id = a.person_id LEFT JOIN position x ON x.person_id = a.person_id LEFT JOIN company c ON c.id = x.company_id ORDER BY a.id"),
    env.DB.prepare("SELECT * FROM company_engagement ORDER BY id"),
  ]);
  const Company = companies.results.map((c) => ({
    company_id: s(c.id), name: s(c.name), one_liner: s(c.one_liner), hq: s(c.hq), sector: s(c.sector), stage: s(c.stage),
    last_round_size_musd: s(c.last_round_size_musd), last_round_date: s(c.last_round_date), prior_round_size_musd: s(c.prior_round_size_musd),
    total_raised_musd: s(c.total_raised_musd), step_up: "", investors: s(c.investors), valuation_busd_reported: s(c.valuation_busd),
    prior_valuation_busd: s(c.prior_valuation_busd), prior_valuation_date: s(c.prior_valuation_date), valuation_date: s(c.valuation_date),
    valuation_source_url: s(c.valuation_source_url), prior_round_label: s(c.prior_round_label), prior_round_date: s(c.prior_round_date),
    prior_round_source_url: s(c.prior_round_source_url), headcount_band: s(c.headcount_band), headcount_source_url: s(c.headcount_source_url), headcount_as_of: s(c.headcount_as_of), total_raised_source_url: s(c.total_raised_source_url), source_url: s(c.source_url), data_source: s(c.data_source), last_verified: s(c.last_verified),
    linkedin_url: s(c.linkedin_url), cbs_lookup: s(c.cbs_lookup), cbs_people_found: s(c.cbs_people_found), ats: s(c.ats), ats_token: s(c.ats_token),
    ats_api_url: s(c.ats_api_url), ats_confidence: s(c.ats_confidence), careers_page_url: s(c.careers_page_url), open_roles_total: s(c.open_roles_total),
    open_nyc_business_roles: s(c.open_nyc_business_roles), ats_checked: s(c.ats_checked),
  }));
  const Person = people.results.map((p) => ({
    person_id: s(p.id), name: s(p.name), linkedin_url: s(p.linkedin_url), headline: s(p.headline), cbs_program: s(p.cbs_program),
    cbs_class_year: s(p.cbs_class_year), profile_checked: p.profile_checked ? "yes" : "no", current_title: s(p.current_title),
    start_month: s(p.start_month), location: s(p.location), past_employers: (JSON.parse(s(p.past_employers) || "[]") as string[]).join("|"),
    function: s(p.function), source: s(p.source), source_url: s(p.source_url), last_verified: s(p.last_verified), opted_out: p.opted_out ? "yes" : "no",
  }));
  const Position = positions.results.map((x) => ({
    position_id: s(x.id), person_id: s(x.person_id), company_id: s(x.company_id), title: s(x.title), relationship: s(x.relationship),
    current: x.current ? "yes" : "no", source_url: s(x.source_url), last_verified: s(x.last_verified), show_on_card: x.show_on_card ? "yes" : "no",
  }));
  const Affiliation = affs.results.map((a) => ({
    affiliation_id: s(a.id), speaker_name: s(a.speaker_name), speaker_title: s(a.speaker_title), company_id: s(a.company_id), company_name: s(a.company_name),
    event_name: s(a.event_name), event_date: s(a.event_date), club: s(a.club), type: s(a.type), source_url: s(a.source_url), status: s(a.status), note: "",
  }));
  const Engagement = engs.results.map((e) => ({
    engagement_id: s(e.id), company_id: s(e.company_id), type: s(e.type), title: s(e.title), academic_year: s(e.academic_year), event_date: s(e.event_date),
    organizer: s(e.organizer), location: s(e.location), people: (JSON.parse(s(e.people) || "[]") as string[]).join("|"), source_url: s(e.source_url), note: s(e.note),
  }));
  return { Company, Person, Position, Affiliation, Engagement };
}

export const csvOf = (rows: Row[]) => (rows.length ? toCsv(rows) : "");
